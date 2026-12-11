import { mkdirSync } from "node:fs";

import { expect, test, type Page } from "@playwright/test";

import { resetData, sql } from "./support";

// hunt: the pictures in README and docs/, taken from the demo data (a made-up
// person and made-up applications), so they show hunt as it is now. Skipped
// in the normal run; to take them again, after `yarn build`:
//
//   HUNT_SCREENSHOTS=1 yarn playwright test e2e/screenshots.spec.ts --project=chromium
//
// They're written to docs/screenshots/, at a laptop's size and a phone's.

test.skip(!process.env.HUNT_SCREENSHOTS, "Only when taking the screenshots (HUNT_SCREENSHOTS=1).");

const OUT = "docs/screenshots";
const SHOTS: readonly { name: string; path: string; ready: (page: Page) => Promise<void> }[] = [
  { name: "dashboard", path: "/", ready: (page) => expect(page.getByRole("heading", { level: 1 })).toBeVisible() },
  { name: "applications", path: "/applications", ready: (page) => expect(page.getByRole("heading", { level: 1, name: "Applications" })).toBeVisible() },
  { name: "to-apply", path: "/apply", ready: (page) => expect(page.getByRole("heading", { level: 1, name: "To apply" })).toBeVisible() },
  { name: "positions", path: "/jobs", ready: (page) => expect(page.getByRole("heading", { level: 1 })).toBeVisible() },
  { name: "settings", path: "/settings", ready: (page) => expect(page.getByRole("heading", { level: 1, name: "Settings" })).toBeVisible() },
];

test.beforeAll(async () => {
  await resetData();
  // No Get started list in the pictures: they show hunt in use.
  await sql(`INSERT INTO "Setting" (key, value, "updatedAt") VALUES ('getStartedHidden', 'true', now()) ON CONFLICT (key) DO UPDATE SET value = 'true'`);
  mkdirSync(OUT, { recursive: true });
});

test.afterAll(async () => {
  await sql(`DELETE FROM "Setting" WHERE key = 'getStartedHidden'`);
});

for (const size of [
  { label: "laptop", viewport: { width: 1440, height: 900 } },
  { label: "phone", viewport: { width: 390, height: 844 } },
] as const) {
  test(`takes the screenshots at a ${size.label}'s size`, async ({ page }) => {
    await page.setViewportSize(size.viewport);
    await page.emulateMedia({ reducedMotion: "reduce", colorScheme: "light" });
    for (const shot of SHOTS) {
      await page.goto(shot.path);
      await shot.ready(page);
      await page.waitForLoadState("networkidle");
      await page.screenshot({ path: `${OUT}/${shot.name}-${size.label}.png`, animations: "disabled" });
    }
  });
}
