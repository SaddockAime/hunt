import { execFileSync } from "node:child_process";
import { copyFileSync } from "node:fs";
import { availableParallelism } from "node:os";

import { Client } from "pg";

import { isSqliteUrl } from "@/lib/database";

import { templateDatabaseUrl, workerDatabaseUrl } from "./db";

/**
 * Once per test run: creates the test database if needed and applies all
 * migrations, then makes a copy of it for each test worker, so the
 * `*.db.test.ts` files can run side by side (hunt). A copy from a template
 * takes a fraction of a second.
 */
export default async function setup() {
  const template = templateDatabaseUrl();
  execFileSync("yarn", ["prisma", "migrate", "deploy"], {
    env: { ...process.env, DATABASE_URL: template },
    stdio: "pipe",
  });
  // Vitest numbers its workers from 1 up to at most this many.
  const workers = Array.from({ length: availableParallelism() }, (_, index) => index + 1);

  if (isSqliteUrl(template)) {
    const file = (url: string) => url.replace(/^file:/, "");
    for (const worker of workers) copyFileSync(file(template), file(workerDatabaseUrl(worker)));
    return;
  }

  const name = (url: string) => decodeURIComponent(new URL(url).pathname.slice(1));
  // From the server's own database: a template can't be copied while someone is connected to it.
  const admin = new URL(template);
  admin.pathname = "/postgres";
  const client = new Client({ connectionString: admin.toString() });
  await client.connect();
  try {
    for (const worker of workers) {
      const copy = name(workerDatabaseUrl(worker));
      // Names end in "_test_w<n>" (workerDatabaseUrl), so nothing else can be dropped here.
      if (!/_test_w\d+$/.test(copy)) throw new Error(`Refusing to recreate "${copy}".`);
      await client.query(`DROP DATABASE IF EXISTS "${copy}" WITH (FORCE)`);
      await client.query(`CREATE DATABASE "${copy}" TEMPLATE "${name(template)}"`);
    }
  } finally {
    await client.end();
  }
}
