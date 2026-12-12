import { expect, test } from "@playwright/test";

import { resetData, sql } from "./support";

// hunt: the Get started list on the dashboard, and Help.
test.beforeAll(resetData);
test.afterAll(async () => {
  await sql(`DELETE FROM "Setting" WHERE key = 'getStartedHidden'`);
});

test("the dashboard's Get started list links to each step and hides for good", { tag: "@smoke" }, async ({ page }) => {
  await page.goto("/");
  const list = page.getByRole("region", { name: "Get started" });
  await expect(list).toContainText(/\d of 8 done\./);
  await list.getByRole("link", { name: /^Turn on the job agent/ }).click();
  await expect(page).toHaveURL("/settings?section=agent");

  await page.goto("/");
  await page.getByRole("region", { name: "Get started" }).getByRole("button", { name: "Hide this list" }).click();
  await expect(page.getByRole("region", { name: "Get started" })).toBeHidden();
  await page.reload();
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.getByRole("region", { name: "Get started" })).toHaveCount(0);
});

test("Help is in the sidebar, with each part linked from the top", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Help" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Help" })).toBeVisible();
  const contents = page.getByRole("navigation", { name: "On this page" });
  await expect(contents.getByRole("link")).toHaveCount(9);
  await contents.getByRole("link", { name: "Words hunt uses" }).click();
  await expect(page).toHaveURL(/#words$/);
  await expect(page.getByRole("region", { name: "Words hunt uses" }).getByRole("term")).toContainText(["Score", "Coverage", "Job agent"]);
});
