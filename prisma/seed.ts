// Seeds the database. Run on every start (see Dockerfile), and by hand with:
//
//   docker/bin/yarn prisma db seed                        built-in themes
//   docker/bin/yarn prisma db seed -- --demo              plus the prototype's sample data
//   docker/bin/yarn prisma db seed -- --demo --reset      replacing an existing profile and applications
//
// The sample data goes to the first account; on a copy with none it makes one,
// jane@example.org with the password "demo-password", to try hunt with.

import { hashPassword } from "@/lib/auth/password-hash";
import { runAs } from "@/lib/current-user";
import { createPrismaClient } from "@/lib/database";
import { scoped } from "@/lib/scope";

import { seedBuiltIns } from "./seed/built-ins";
import { DemoRefused, seedDemo } from "./seed/demo";

const KNOWN_FLAGS = new Set(["--demo", "--reset"]);

async function main() {
  const flags = new Set(process.argv.slice(2));
  for (const flag of flags) {
    if (!KNOWN_FLAGS.has(flag)) throw new Error(`Unknown option ${flag}. Use --demo, optionally with --reset.`);
  }
  if (flags.has("--reset") && !flags.has("--demo")) throw new Error("--reset only works together with --demo.");

  const db = createPrismaClient(process.env.DATABASE_URL ?? "");
  try {
    await seedBuiltIns(db);
    console.log("Seeded the built-in themes.");

    if (flags.has("--demo")) {
      const account =
        (await db.user.findFirst({ where: { passwordHash: { not: "" } }, orderBy: { createdAt: "asc" } })) ??
        (await db.user.create({ data: { email: "jane@example.org", passwordHash: await hashPassword("demo-password"), admin: true } }));
      const { applications } = await runAs(account.id, () => seedDemo(scoped(db), { reset: flags.has("--reset") }));
      console.log(`Loaded the demo data: Jane Doe's profile and ${applications} applications, for ${account.email}.`);
    }
  } finally {
    await db.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof DemoRefused ? error.message : error);
  process.exitCode = 1;
});
