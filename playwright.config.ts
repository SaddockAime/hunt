import { defineConfig, devices } from "@playwright/test";

import { APP_PORT, appEnv, FAKE_AI_PORT, FAKE_GOOGLE_PORT, FAKE_JOBS_PORT, SHARD_SUFFIX, STORAGE_STATE } from "./e2e/support";

// End-to-end tests (E11-2): a production build (`yarn build` first) with its
// own database, a fake AI server and fake job sources, in headless Chromium.
// See DEVELOPMENT.md → "End-to-end tests".

// The static files the standalone server doesn't copy itself; scripts/e2e.sh copies them once for all its runs.
const copyStatic = process.env.E2E_STATIC_COPIED ? "" : "cp -r public .next/standalone/ && cp -r .next/static .next/standalone/.next/ && ";

export default defineConfig({
  testDir: "e2e",
  // hunt: runs side by side (scripts/e2e.sh --shards) keep their traces apart.
  outputDir: `test-results/e2e${SHARD_SUFFIX}`,
  // One database and one server a run, so one test at a time. For speed,
  // scripts/e2e.sh starts several runs side by side, each with its own
  // database, server and share of the spec files (--shard).
  workers: 1,
  fullyParallel: false,
  forbidOnly: Boolean(process.env.CI),
  // One more try in CI, and in the side-by-side runs (scripts/e2e.sh), where three
  // servers share the machine; a test that needed it is reported as flaky.
  retries: process.env.CI || process.env.E2E_SHARD ? 1 : 0,
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : [["list"]],
  timeout: 60_000,
  expect: { timeout: 10_000 },
  use: {
    baseURL: `http://localhost:${APP_PORT}`,
    trace: "retain-on-failure",
    viewport: { width: 1400, height: 900 },
  },
  projects: [
    { name: "setup", testMatch: /setup\.ts$/ },
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"], viewport: { width: 1400, height: 900 }, storageState: STORAGE_STATE },
      // hunt: phone.spec.ts is for the phone project only.
      testIgnore: /phone\.spec\.ts$/,
      dependencies: ["setup"],
    },
    {
      // hunt: hunt on a phone, a Pixel 7's screen with touch, in the same Chromium.
      name: "phone",
      testMatch: /phone\.spec\.ts$/,
      use: { ...devices["Pixel 7"], storageState: STORAGE_STATE },
      dependencies: ["setup"],
    },
  ],
  webServer: [
    {
      command: "node e2e/fake-ai.mts",
      url: `http://localhost:${FAKE_AI_PORT}/health`,
      env: { FAKE_AI_PORT: String(FAKE_AI_PORT) },
      reuseExistingServer: false,
    },
    {
      command: "node e2e/fake-jobs.mts",
      url: `http://localhost:${FAKE_JOBS_PORT}/health`,
      env: { FAKE_JOBS_PORT: String(FAKE_JOBS_PORT) },
      reuseExistingServer: false,
    },
    {
      command: "node e2e/fake-google.mts",
      url: `http://localhost:${FAKE_GOOGLE_PORT}/health`,
      env: { FAKE_GOOGLE_PORT: String(FAKE_GOOGLE_PORT) },
      reuseExistingServer: false,
    },
    {
      // The standalone server, as in the production image.
      command: `yarn prisma migrate deploy && ${copyStatic}node .next/standalone/server.js`,
      url: `http://localhost:${APP_PORT}/login`,
      env: { ...appEnv(), HOSTNAME: "127.0.0.1" },
      reuseExistingServer: false,
      timeout: 120_000,
    },
  ],
});
