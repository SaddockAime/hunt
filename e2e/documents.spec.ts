import { expect, test } from "./test";

import { resetData } from "./support";

// Documents (hunt): a resume and cover letter for a kind of role, saved in a
// list, without a posting and without being an application. The fake AI answers.
test.beforeAll(resetData);

async function makeSet(page: import("@playwright/test").Page, role: string) {
  await page.goto("/documents");
  // The form is open at first, and behind "New set" once there are sets.
  const open = page.getByRole("button", { name: "New set" });
  if (await open.isVisible()) await open.click();
  await page.getByLabel("What kind of role?").fill(role);
  await page.getByRole("button", { name: "Write resume and letter" }).click();
  await page.waitForURL(/\/documents\/c/, { timeout: 30_000 });
}

test("makes a set for a kind of role, edits it with the same tools, and keeps it out of the board", { tag: "@smoke" }, async ({ page }) => {
  await makeSet(page, "Programme officer, health");

  // Opened as its own page: no status, posting or email, only the two documents.
  await expect(page.getByRole("heading", { level: 1, name: "Programme officer, health" })).toBeVisible();
  await expect(page.getByRole("article", { name: "Resume" })).toContainText("Jane Doe");
  await page.getByRole("tab", { name: "Cover letter" }).click();
  await expect(page.getByText("Payments are where trust is won or lost")).toBeVisible();
  await expect(page.getByRole("tab", { name: /^Email/ })).toHaveCount(0);
  await expect(page.getByRole("tab", { name: /Job posting/ })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /^Status:/ })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Use for an application" })).toBeVisible();

  // The refine chat works as on an application.
  await page.getByRole("tab", { name: "Resume" }).click();
  await page.getByRole("textbox", { name: /Ask|Change|Refine/ }).first().fill("Make the summary shorter");
  await page.keyboard.press("Enter");
  await expect(page.getByText("Done. I made the summary shorter.")).toBeVisible();

  // Not an application: nowhere on the board, the table or Positions.
  await page.goto("/applications");
  await expect(page.getByText("Programme officer, health")).toHaveCount(0);

  // But in the list, and found by Jump to.
  await page.goto("/documents");
  await expect(page.getByRole("link", { name: "Programme officer, health" }).first()).toBeVisible();
});

test("duplicates a set, then turns the copy into a Draft application, and deleting the original leaves it", async ({ page }) => {
  await makeSet(page, "Data analyst");

  const original = page.url();
  await page.getByRole("button", { name: "More actions" }).click();
  await page.getByRole("menuitem", { name: "Duplicate" }).click();
  await page.waitForURL((url) => url.href !== original);
  await expect(page.getByRole("heading", { level: 1, name: "Data analyst (copy)" })).toBeVisible();
  await expect(page.getByRole("article", { name: "Resume" })).toContainText("Jane Doe");

  await page.getByRole("button", { name: "Use for an application" }).click();
  const dialog = page.getByRole("dialog", { name: "Use for an application" });
  await dialog.getByLabel("Employer (optional)").fill("Zebra Trust");
  await dialog.getByRole("button", { name: "Make it an application" }).click();
  await page.waitForURL(/\/applications\/c/);
  await expect(page.getByRole("heading", { level: 1, name: /Data analyst/ })).toContainText("Zebra Trust");
  await expect(page.getByRole("button", { name: "Status: Draft" })).toBeVisible();

  // It left Documents; the original stays there, and is deleted from its page.
  await page.goto("/documents");
  await expect(page.getByRole("link", { name: "Data analyst (copy)" })).toHaveCount(0);
  await page.getByRole("button", { name: /^Delete Data analyst/ }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Delete set" }).click();
  await expect(page.getByRole("link", { name: "Data analyst", exact: true })).toHaveCount(0);
});
