import "server-only";

import path from "node:path";

import { z } from "zod";

import { withGeneratedSecret } from "@/lib/generated-secret";

const SECRET_MIN_LENGTH = 32;
const GENERATE_SECRET = "for example the output of `openssl rand -base64 32`";

// An empty value (`HUNT_SMTP_URL=` in .env) counts as unset.
const unsetIfEmpty = (value: unknown) =>
  typeof value === "string" && value.trim() === "" ? undefined : value;

const required = (name: string, fix: string) =>
  z.preprocess(
    unsetIfEmpty,
    z.string({ error: `${name} is not set. ${fix}` }),
  );

const optional = <T extends z.ZodType>(schema: T) =>
  z.preprocess(unsetIfEmpty, schema.optional());

const schema = z.object({
  DOSSIER_SECRET: required(
    "DOSSIER_SECRET",
    `Set it to a random string of at least ${SECRET_MIN_LENGTH} characters, ${GENERATE_SECRET}, or leave it out and give hunt a data folder it can write to (DOSSIER_DATA_DIR, /data by default): it makes one there.`,
  ).pipe(
    z.string().min(SECRET_MIN_LENGTH, {
      error: (issue) =>
        `DOSSIER_SECRET is too short (${String(issue.input).length} characters). Use at least ${SECRET_MIN_LENGTH} random characters, ${GENERATE_SECRET}.`,
    }),
  ),
  DATABASE_URL: required("DATABASE_URL", "Set it to your PostgreSQL connection string, e.g. postgresql://user:password@host:5432/dossier.").pipe(
    // Never echo the value: it contains the database password.
    z.string().regex(/^postgres(ql)?:\/\//, { error: "DATABASE_URL must be a PostgreSQL connection string starting with postgresql://." }),
  ),
  DOSSIER_DATA_DIR: z
    .preprocess(unsetIfEmpty, z.string().default("/data"))
    .transform((dir) => path.resolve(dir)),
  // The SMTP account hunt sends its own mail from (password resets, new jobs),
  // e.g. smtps://user:password@smtp.example.com:465. Never echo the value.
  HUNT_SMTP_URL: optional(z.url({ protocol: /^smtps?$/, error: "HUNT_SMTP_URL must be an smtp:// or smtps:// URL." })),
  HUNT_MAIL_FROM: optional(z.string().trim()),
  // The address hunt is reached at, e.g. https://jobs.example.com, for the
  // links in its mail; needed to send mail.
  DOSSIER_PUBLIC_URL: optional(
    z.url({ protocol: /^https?$/, error: "DOSSIER_PUBLIC_URL must be an http:// or https:// URL." }).transform((url) => url.replace(/\/+$/, "")),
  ),
  // For the end-to-end tests only: sends every job source's requests to
  // <url>/<source> instead, where a fake source answers (e2e/fake-jobs.mts).
  DOSSIER_JOBS_TEST_BASE_URL: optional(
    z.url({ protocol: /^https?$/, error: "DOSSIER_JOBS_TEST_BASE_URL must be an http:// or https:// URL." }),
  ),
  // Set to 1 to let people enter an AI server on this computer or its local
  // network: only on a copy whose every account you trust.
  HUNT_ALLOW_LOCAL_AI: optional(z.string().trim()),
}).refine((values) => !values.HUNT_SMTP_URL || values.DOSSIER_PUBLIC_URL, {
  error: "DOSSIER_PUBLIC_URL must be set with HUNT_SMTP_URL, for the links in hunt's mail.",
});

export type Env = z.infer<typeof schema>;

/** Thrown when the environment is invalid; `problems` has one message per variable. */
export class EnvError extends Error {
  constructor(readonly problems: string[]) {
    super(`Invalid environment:\n${problems.join("\n")}`);
    this.name = "EnvError";
  }
}

/** Validates the environment. Messages name the variable and how to fix it, never its value. */
export function parseEnv(source: Record<string, string | undefined>): Env {
  const result = schema.safeParse(source);
  if (!result.success) {
    throw new EnvError(result.error.issues.map((issue) => issue.message));
  }
  return result.data;
}

let cached: Env | undefined;

function load(): Env {
  // hunt: without DOSSIER_SECRET, the one made in the data folder (generated-secret.ts).
  cached ??= parseEnv(withGeneratedSecret(process.env));
  return cached;
}

/**
 * The validated environment. It's parsed on first use rather than on import,
 * so `next build` works without the secrets; `checkEnvOnStartup()` makes sure
 * a running server has them.
 */
export const env: Readonly<Env> = new Proxy({} as Env, {
  get: (_, key) => load()[key as keyof Env],
});

/** Called once from `register()` in instrumentation.ts: stops the server if the environment is invalid. */
export function checkEnvOnStartup(): void {
  try {
    load();
  } catch (error) {
    if (!(error instanceof EnvError)) throw error;
    for (const problem of error.problems) {
      console.error(`hunt can't start: ${problem}`);
    }
    process.exit(1);
  }
}
