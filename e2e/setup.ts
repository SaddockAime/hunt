import { expect, test as setup } from "@playwright/test";

import { keepData, seedData, signIn, STORAGE_STATE } from "./support";

// Before the specs: the demo data, JSearch switched on, and a signed-in session they all share.
setup("sign in", async ({ page }) => {
  await seedData();
  await page.goto("/login");
  await signIn(page);
  await expect(page).toHaveURL("/");
  await page.context().storageState({ path: STORAGE_STATE });

  // In the app, so the key is stored as it would be.
  await page.goto("/settings?section=jobs");
  await page.getByRole("switch", { name: "JSearch" }).click();
  await page.getByLabel("API key").fill("e2e-jsearch-key");
  await page.getByLabel("API key").press("Enter");
  await expect(page.getByRole("button", { name: "Test connection" })).toBeEnabled();
  await page.getByRole("button", { name: "Test connection" }).click();
  await expect(page.getByText(/works|Connected/i).first()).toBeVisible();

  await keepData();
});
