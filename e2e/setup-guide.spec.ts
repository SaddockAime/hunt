import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "./test";

import { resetData, sql } from "./support";

// The setup guide (E21): it opens by itself for a new account and walks from
// a CV to the first jobs, with no AI key.
test.beforeEach(async ({ page }) => {
  await resetData();
  // Axe reads colours as they are (#381): a button's colour transition under the pointer, caught halfway, failed contrast now and then.
  await page.emulateMedia({ reducedMotion: "reduce" });
});

async function expectAccessible(page: Page) {
  const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
  // Each with the elements it found, so a failure that doesn't repeat can still be traced.
  const serious = violations.filter((violation) => violation.impact === "serious" || violation.impact === "critical");
  expect(serious.map((violation) => `${violation.id}: ${violation.nodes.map((node) => `${node.target.join(" ")} ${node.any[0]?.message ?? ""}`).join("; ")}`)).toEqual([]);
}

const newAccount = async () => {
  await sql(`DELETE FROM "Application"`);
  await sql(`DELETE FROM "ProfileField" WHERE key = 'name'`);
  await sql(`DELETE FROM "Setting" WHERE key IN ('setupGuide', 'provider', 'baseUrl', 'model')`);
};

test("opens by itself for a new account and ends on the jobs, without an AI key", { tag: "@smoke" }, async ({ page }) => {
  await newAccount();
  await page.goto("/");
  await expect(page).toHaveURL("/welcome");
  await expect(page.getByRole("heading", { name: "Welcome to hunt" })).toBeVisible();
  await expectAccessible(page);

  await page.getByRole("link", { name: "Let's start →" }).click();
  await expect(page.getByRole("heading", { name: "Your CV" })).toBeVisible();
  await expect(page.locator("input[type=file]")).toBeAttached();
  await expectAccessible(page);
  await page.getByRole("link", { name: "Skip this step →" }).click();

  await expect(page.getByRole("heading", { name: "The work you want" })).toBeVisible();
  await page.getByLabel("What work are you looking for?").fill("product designer");
  await page.getByLabel("Country").selectOption("nl");
  await expectAccessible(page);
  await page.getByRole("button", { name: "Show me jobs" }).click();
  await expect(page).toHaveURL(/\/jobs\?found=/);
  await expect(page.getByRole("list", { name: "Postings" })).toContainText("Ledgerly");
});

test("leaving it goes to the app for good", async ({ page }) => {
  await newAccount();
  await page.goto("/");
  await expect(page).toHaveURL("/welcome");
  await page.getByRole("button", { name: "Leave setup" }).click();
  await expect(page).toHaveURL("/");
  await expect.poll(async () => (await sql<{ value: string }>(`SELECT value FROM "Setting" WHERE key = 'setupGuide'`))[0]?.value ?? "").toContain("true");
  await page.goto("/");
  await expect(page).toHaveURL("/");
});
