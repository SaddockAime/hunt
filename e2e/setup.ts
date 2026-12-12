import { expect, test as setup } from "@playwright/test";

import { PASSWORD, seedData, STORAGE_STATE } from "./support";

// Before the specs: the demo data, and a signed-in session they all share.
setup("sign in", async ({ page }) => {
  // The demo data, seeded once and kept for every reset after (support.ts).
  await seedData();
  await page.goto("/login");
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL("/");
  await page.context().storageState({ path: STORAGE_STATE });
});
