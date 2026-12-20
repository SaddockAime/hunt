import { rmSync } from "node:fs";
import path from "node:path";

import { expect, test } from "./test";

import { stepAt, totpCode } from "../src/lib/auth/totp";

import { appEnv, APP_PORT, PASSWORD, sql, STORAGE_STATE } from "./support";

// hunt: two-step sign-in. Turned on in Settings → Sign-in with a code from an
// authenticator app (made here from the key the page shows); afterwards
// signing in takes the password and a code, or a recovery code once.

const twoStepFile = () => path.join(appEnv().DOSSIER_DATA_DIR, "two-step.json");

test.afterEach(async ({ page }) => {
  // Whatever happened, the other tests sign in with the password alone. A request
  // still on its way could turn it on after the file is gone, so it's let finish first.
  await page.waitForLoadState("networkidle").catch(() => {});
  await page.close();
  rmSync(twoStepFile(), { force: true });
  await sql(`DELETE FROM "LoginThrottle"`);
});

test("turns on with an authenticator code, then signs in with a code or a recovery code", { tag: "@smoke" }, async ({ page, browser }) => {
  await page.goto("/settings?section=signin");
  await expect(page.getByRole("heading", { name: "Sign-in" })).toBeVisible();
  await page.getByRole("button", { name: "Set up two-step sign-in" }).click();
  await expect(page.getByRole("img", { name: "QR code for your authenticator app" })).toBeVisible();
  const key = (await page.getByLabel("Setup key").textContent())!.replace(/\s/g, "");
  expect(key).toMatch(/^[A-Z2-7]{32}$/);

  await page.getByLabel("Your hunt password").fill(PASSWORD);
  await page.getByLabel("Type the 6-digit code it shows").fill("000000");
  await page.getByRole("button", { name: "Turn on" }).click();
  await expect(page.getByText("That code didn't work.")).toBeVisible();
  await page.getByLabel("Type the 6-digit code it shows").fill(totpCode(key, stepAt(Date.now())));
  await page.getByRole("button", { name: "Turn on" }).click();
  // Checking the password takes a moment: wait for the codes before reading them.
  await expect(page.getByRole("list", { name: "Recovery codes" }).getByRole("listitem")).toHaveCount(10);
  const codes = await page.getByRole("list", { name: "Recovery codes" }).getByRole("listitem").allTextContents();
  expect(codes).toHaveLength(10);
  await page.getByRole("button", { name: "I've saved them" }).click();
  await expect(page.getByText(/^Two-step sign-in is on since/)).toBeVisible();
  await expect(page.getByText("10 recovery codes left.")).toBeVisible();

  // Turning it on signed out every other browser: the session the tests share no longer gets in.
  const other = await browser.newContext({ baseURL: `http://localhost:${APP_PORT}`, storageState: STORAGE_STATE });
  const elsewhere = await other.newPage();
  await elsewhere.goto("/applications");
  await expect(elsewhere).toHaveURL(/\/login/);
  await other.close();
  // This one stays signed in.
  await page.reload();
  await expect(page.getByText(/^Two-step sign-in is on since/)).toBeVisible();

  // Signed out: the password alone isn't enough any more.
  const stranger = await browser.newContext({ baseURL: `http://localhost:${APP_PORT}`, storageState: { cookies: [], origins: [] } });
  const login = await stranger.newPage();
  await login.goto("/login");
  await login.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await login.getByRole("button", { name: "Sign in" }).click();
  await expect(login.getByRole("alert").filter({ hasText: /./ })).toHaveText("Enter the 6-digit code from your authenticator app, or a recovery code.");
  await expect(login.getByLabel("Code from your authenticator app")).toBeFocused();

  // A recovery code gets in, once.
  await login.getByLabel("Code from your authenticator app").fill(codes[0]);
  await login.getByRole("button", { name: "Sign in" }).click();
  await expect(login).toHaveURL("/");
  await stranger.clearCookies();
  await login.goto("/login");
  await login.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await login.getByLabel("Code from your authenticator app").fill(codes[0]);
  await login.getByRole("button", { name: "Sign in" }).click();
  await expect(login.getByRole("alert").filter({ hasText: /./ })).toContainText("That code didn't work.");

  // The app's next code does too (the one that turned it on is used up).
  await login.getByLabel("Code from your authenticator app").fill(totpCode(key, stepAt(Date.now()) + 1));
  await login.getByRole("button", { name: "Sign in" }).click();
  await expect(login).toHaveURL("/");
  await stranger.close();

  // Turning it off asks for the password.
  await page.reload();
  await expect(page.getByText("9 recovery codes left.")).toBeVisible();
  await page.getByRole("button", { name: "Turn off two-step sign-in" }).click();
  await page.getByLabel("Your password, to turn it off").fill("not it");
  await page.getByRole("button", { name: "Turn off", exact: true }).click();
  await expect(page.getByText("That's not your password.")).toBeVisible();
  await page.getByLabel("Your password, to turn it off").fill(PASSWORD);
  await page.getByRole("button", { name: "Turn off", exact: true }).click();
  await expect(page.getByText("Two-step sign-in is off", { exact: true })).toBeVisible();
});
