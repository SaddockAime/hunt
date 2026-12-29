import { globSync, readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

// E11-5: every way into the server checks the session itself, so a proxy
// matcher mistake can't expose data. Server Actions go through action() or
// adminAction(), route handlers through route(); these are the only exceptions.
// hunt: and every query is held to the signed-in user (scope.ts), so nothing
// may go around that client, or write SQL nobody has looked at.
const SIGNED_OUT_ACTIONS = new Map([
  // publicAction: signing in, and the same through the form's own submit (#187)
  ["src/app/login/actions.ts", ["signIn", "signInWithForm"]],
  ["src/lib/auth/actions.ts", ["signOut"]], // only clears the cookie
  // The first account: refused once there is one, and without the setup code (owner-code.ts)
  ["src/app/first-run/actions.ts", ["makeFirstAccount"]],
  // An account from an invite, which is the proof here
  ["src/app/sign-up/actions.ts", ["signUp"]],
  // Forgot your password: a new one needs the emailed link's token
  ["src/app/reset-password/actions.ts", ["askForResetLink", "chooseNewPassword"]],
]);
const OPEN_ROUTES = new Set([
  "src/app/api/health/route.ts", // for health checks; says nothing private
]);
/** Pages anyone may open: none shows anything of an account's. */
const OPEN_PAGES = new Set([
  "src/app/home/page.tsx",
  "src/app/login/page.tsx",
  "src/app/first-run/page.tsx",
  "src/app/sign-up/page.tsx",
  "src/app/reset-password/page.tsx",
  "src/app/privacy/page.tsx",
  "src/app/terms/page.tsx",
]);

const sources = globSync("src/**/*.{ts,tsx}").filter((file) => !/\.test\.tsx?$/.test(file) && !file.startsWith("src/generated/"));
const read = (file: string) => readFileSync(file, "utf8");
const isActionFile = (source: string) => /^\s*["']use server["'];?/.test(source);
const exportsOf = (source: string) => [...source.matchAll(/^export\s+(?:async\s+)?(?:const|function|let|var|default)\s*(\w*)\s*(?:=\s*(\w+))?/gm)];

describe("session checks (E11-5)", () => {
  const actionFiles = sources.filter((file) => isActionFile(read(file)));

  it("finds the Server Action files and route handlers", () => {
    expect(actionFiles.length).toBeGreaterThan(10);
    expect(globSync("src/app/**/route.ts").length).toBeGreaterThan(5);
  });

  it("defines every Server Action with action() or adminAction()", () => {
    const unchecked = actionFiles.flatMap((file) =>
      exportsOf(read(file))
        .filter(([, name, wrapper]) => wrapper !== "action" && wrapper !== "adminAction" && !SIGNED_OUT_ACTIONS.get(file)?.includes(name))
        .map(([line]) => `${file}: ${line}`),
    );
    expect(unchecked).toEqual([]);
  });

  it("marks whole files only, never single functions, as Server Actions", () => {
    const inline = sources.filter((file) => {
      const source = read(file);
      return source.match(/^\s*["']use server["'];?\s*$/gm)?.length !== (isActionFile(source) ? 1 : undefined);
    });
    expect(inline).toEqual([]);
  });

  it("checks the session on every page but the ones anyone may open", () => {
    // The (app) layout checks for everything inside it; print pages take the renderer's token too.
    expect(read("src/app/(app)/layout.tsx")).toContain("await verifySession()");
    const unchecked = globSync("src/app/**/page.tsx").filter(
      (file) => !file.startsWith("src/app/(app)/") && !OPEN_PAGES.has(file) && !/await (verifySession|verifyPrintAccess)\(/.test(read(file)),
    );
    expect(unchecked).toEqual([]);
  });

  it("defines every route handler with route()", () => {
    const unchecked = globSync("src/app/**/route.ts")
      .filter((file) => !OPEN_ROUTES.has(file))
      .flatMap((file) =>
        exportsOf(read(file))
          .filter(([, name, wrapper]) => /^(GET|HEAD|POST|PUT|PATCH|DELETE|OPTIONS)$/.test(name) && wrapper !== "route")
          .map(([line]) => `${file}: ${line}`),
      );
    expect(unchecked).toEqual([]);
  });
});

// Everything that runs against the database, tests aside.
const databaseSources = [...sources, ...globSync("{prisma,scripts,docker}/**/*.{ts,mts,js,mjs}").filter((file) => !/\.test\./.test(file))];

/** The files that mention `pattern` and aren't in `allowed`. */
const outside = (pattern: RegExp, allowed: string[]) => databaseSources.filter((file) => !allowed.includes(file) && pattern.test(read(file)));

describe("the database is only reached through the user-scoped client", () => {
  it("holds the app's client to the current user", () => {
    expect(read("src/lib/prisma.ts")).toContain("scoped(createPrismaClient(env.DATABASE_URL))");
    expect(read("src/test/db.ts")).toContain("scoped(createPrismaClient(testDatabaseUrl()))");
  });

  it("makes an unscoped client nowhere else", () => {
    const allowed = [
      "src/lib/database.ts", // defines it
      "src/lib/prisma.ts", // scopes it
      "src/test/db.ts", // scopes it, for tests
      "prisma/seed.ts", // a developer's command, outside any request
    ];
    expect(outside(/\bcreatePrismaClient\b|["'](@\/lib\/database|\.\/database)["']/, allowed)).toEqual([]);
  });

  it("uses the generated PrismaClient only as a type, but for that one definition", () => {
    const valueImports = (source: string) =>
      [...source.matchAll(/^(?:import|export)\s+(type\s+)?\{([^}]*)\}\s*from\s*["'][^"']*generated\/prisma\/client["']/gm)].some(
        ([, typeOnly, names]) => !typeOnly && names.split(",").some((name) => /^PrismaClient\b/.test(name.trim())),
      );
    // A whole-module or dynamic import would reach the constructor without naming it.
    const wholeModule = /(import\s*\*\s*as\s+\w+\s+from|export\s*\*\s*from|await\s+import\(|require\()\s*["'][^"']*generated\/prisma\/client["']/;
    const found = databaseSources.filter((file) => valueImports(read(file)) || wholeModule.test(read(file)));
    expect(found).toEqual(["src/lib/database.ts"]);
    expect(outside(/new\s+PrismaClient\b|@prisma\/adapter-pg/, ["src/lib/database.ts"])).toEqual([]);
  });

  it("opens no connection of its own with pg, but for the job agent's per-person lock", () => {
    const allowed = [
      "src/lib/agent/scan-lock.ts", // only takes an advisory lock, keyed on the user
      "src/test/db-global-setup.ts", // copies the empty test database
    ];
    expect(outside(/(from\s*|import\(|require\()["']pg["']/, allowed)).toEqual([]);
  });
});

/**
 * Raw SQL goes around scope.ts, so each statement names the user, or is here:
 * how it starts, once for each time the file runs it.
 */
const REVIEWED_RAW_SQL: Record<string, string[]> = {
  "src/lib/db-lock.ts": ["SELECT pg_advisory_xact_lock("], // no rows
  "src/lib/auth/users.ts": ["SELECT pg_advisory_xact_lock("], // no rows
  // Row locks that change nothing. What's read or changed after goes through the scoped client, which only finds the user's own.
  "src/lib/status-changes.ts": ['UPDATE "Application" SET id = id WHERE', 'UPDATE "Application" SET id = id WHERE'],
  "src/lib/agent/draft.ts": ['UPDATE "AgentCandidate" SET id = id WHERE'],
  "src/lib/auth/login-throttle.ts": ['INSERT INTO "LoginThrottle"'], // counts attempts before anyone is signed in
  "src/app/api/health/route.ts": ["SELECT 1"],
  "src/test/db.ts": ["SELECT tablename FROM pg_tables", ""], // empties the test database; the second runs the statement it built
};

/** What follows each mention of a raw query: its template, or its arguments. */
const rawStatements = (source: string) =>
  [...source.matchAll(/\$(?:queryRaw|executeRaw)\w*/g)].map((match) => {
    const after = source.slice(match.index + match[0].length);
    return /^\s*(?:<[^`(]*>)?\s*(`[^`]*`|\([^)]*\))/.exec(after)?.[1] ?? "";
  });

describe("raw SQL", () => {
  it("names the user it's for, or is on the reviewed list", () => {
    const unreviewed = databaseSources.flatMap((file) => {
      const expected = [...(REVIEWED_RAW_SQL[file] ?? [])];
      return rawStatements(read(file))
        .filter((statement) => !/\b(userId|currentUserId)\b/.test(statement))
        .filter((statement) => {
          const text = statement.slice(1).replace(/\s+/g, " ").trim();
          // The empty entry takes what none of the others did.
          let at = expected.findIndex((start) => start !== "" && text.startsWith(start));
          if (at < 0) at = expected.indexOf("");
          if (at < 0) return true;
          expected.splice(at, 1);
          return false;
        })
        .map((statement) => `${file}: ${statement || "(not a literal statement)"}`);
    });
    expect(unreviewed).toEqual([]);
  });

  it("has no entry on that list for SQL that's gone", () => {
    for (const [file, starts] of Object.entries(REVIEWED_RAW_SQL)) {
      expect(rawStatements(read(file)).length, file).toBeGreaterThanOrEqual(starts.length);
    }
  });
});
