import { expect, test } from "./test";

import { APP_PORT, resetData, sql } from "./support";

// Accounts: the person who runs the copy invites someone, who signs up and
// sees only their own things, and can delete their account again.
test.beforeAll(resetData);
test.afterAll(resetData);

test("an invited person gets an account of their own, and can delete it", { tag: "@smoke" }, async ({ page, browser }) => {
  await page.goto("/settings?section=people");
  await page.getByLabel("Who it's for").fill("Aline");
  await page.getByRole("button", { name: "Make an invite link" }).click();
  const code = (await page.getByRole("list", { name: "Invites" }).locator("code").textContent())!;

  const context = await browser.newContext({ baseURL: `http://localhost:${APP_PORT}`, storageState: { cookies: [], origins: [] } });
  const theirs = await context.newPage();
  await theirs.goto("/sign-up");
  await theirs.getByLabel("Invite code").fill("WRONG-CODE");
  await theirs.getByLabel("Your email").fill("aline@example.org");
  await theirs.getByLabel("Password", { exact: true }).fill("aline-password");
  await theirs.getByLabel("The same password again").fill("aline-password");
  await theirs.getByRole("button", { name: "Create the account" }).click();
  await expect(theirs.getByText("That invite code doesn't work.")).toBeVisible();

  await theirs.getByLabel("Invite code").fill(code);
  await theirs.getByRole("button", { name: "Create the account" }).click();
  await expect(theirs).toHaveURL("/welcome");
  await theirs.getByRole("button", { name: "Leave setup" }).click();
  await expect(theirs).toHaveURL("/");

  // Nothing of the first account's, and nothing of its powers.
  await theirs.goto("/applications");
  await expect(theirs.getByRole("heading", { level: 1, name: "Applications" })).toBeVisible();
  await expect(theirs.getByText("Ledgerly")).toHaveCount(0);
  const [{ id }] = await sql<{ id: string }>(`SELECT id FROM "Application" LIMIT 1`);
  await theirs.goto(`/applications/${id}`);
  await expect(theirs.getByText("Ledgerly")).toHaveCount(0);
  await theirs.goto("/settings?section=people");
  await expect(theirs.getByRole("list", { name: "Accounts" })).toHaveCount(0);

  await theirs.goto("/settings?section=data");
  await theirs.getByLabel("Your password").fill("aline-password");
  await theirs.getByRole("button", { name: "Delete my account" }).click();
  await expect(theirs).toHaveURL(/\/(login)?$/);
  expect(await sql(`SELECT id FROM "User" WHERE email = 'aline@example.org'`)).toEqual([]);
  await context.close();

  // The first account is as it was.
  await page.goto("/applications");
  await expect(page.getByText("Ledgerly").first()).toBeVisible();
});

test("privacy and terms are open to anyone", async ({ browser }) => {
  const context = await browser.newContext({ baseURL: `http://localhost:${APP_PORT}`, storageState: { cookies: [], origins: [] } });
  const visitor = await context.newPage();
  await visitor.goto("/privacy");
  await expect(visitor.getByRole("heading", { level: 1, name: "Privacy" })).toBeVisible();
  await visitor.getByRole("link", { name: "Terms" }).click();
  await expect(visitor.getByRole("heading", { level: 1, name: "Terms" })).toBeVisible();
  await context.close();
});
