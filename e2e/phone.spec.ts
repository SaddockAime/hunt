import AxeBuilder from "@axe-core/playwright";
import { devices, expect, test, type Page } from "./test";

import { APP_PORT, resetData } from "./support";

// hunt on a phone (the "phone" project in playwright.config.ts: a Pixel 7's
// screen, touch and user agent). The sidebar becomes a tab bar and a menu,
// nothing is wider than the screen, the apply session fills it with its
// buttons in reach, and hunt can be installed as an app without leaking
// anything to someone who isn't signed in.
test.beforeAll(resetData);

async function expectAccessible(page: Page) {
  // Something that arrives during the scan, such as today's note once it has loaded, would start a new fade
  // after the wait below. With reduced motion it's simply there, as it will be once the fade is over.
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.waitForFunction(() => document.getAnimations().every((animation) => animation.playState !== "running" || animation.effect?.getComputedTiming().endTime === Infinity));
  const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
  await page.emulateMedia({ reducedMotion: null });
  const serious = violations
    .filter((violation) => violation.impact === "serious" || violation.impact === "critical")
    .map((violation) => `${violation.id}: ${violation.help} (${violation.nodes.map((node) => node.target.join(" ")).join(", ")})`);
  expect(serious).toEqual([]);
}

/**
 * What sticks out past the phone's screen: none of it, or its elements. The
 * screen's width, not the window's: Chrome widens the layout to fit content
 * that's too wide, so the window would always seem to fit.
 */
const widerThanTheScreen = (page: Page) =>
  page.evaluate(() => {
    const width = window.screen.width;
    if (document.documentElement.scrollWidth <= width) return [];
    const clipped = (element: Element) => {
      for (let parent = element.parentElement; parent; parent = parent.parentElement) {
        if (/(auto|scroll|hidden|clip)/.test(getComputedStyle(parent).overflowX)) return parent !== document.body && parent !== document.documentElement;
      }
      return false;
    };
    return [...document.querySelectorAll("body *")]
      .filter((element) => element.getBoundingClientRect().right > width + 1 && !clipped(element))
      .slice(0, 5)
      .map((element) => `${element.tagName.toLowerCase()}.${String(element.className).slice(0, 80)}: ${Math.round(element.getBoundingClientRect().right)}px`);
  });

const SCREENS = ["/", "/apply", "/jobs", "/applications", "/applications?view=table", "/agent", "/profile", "/resume", "/settings"];

for (const screen of SCREENS) {
  test(`${screen} fits a phone's screen and passes the accessibility check`, async ({ page }) => {
    await page.goto(screen);
    await expect(page.getByRole("navigation", { name: "Shortcuts" })).toBeVisible();
    // The sidebar waits behind the Menu button.
    await expect(page.getByRole("navigation", { name: "Main" })).toBeHidden();
    expect(await widerThanTheScreen(page)).toEqual([]);
    await expectAccessible(page);
  });
}

// The rest of what's used on a phone: a fit check each (their accessibility is checked on a computer's screen, in accessibility.spec.ts).
const MORE_SCREENS = [
  "/new",
  "/help",
  "/settings?section=signin",
  "/settings?section=documents",
  "/settings?section=data",
  "/settings?section=emails",
  "/settings?section=people",
];

test("the other screens fit a phone's screen too", async ({ page }) => {
  for (const screen of MORE_SCREENS) {
    await page.goto(screen);
    await expect(page.getByRole("navigation", { name: "Shortcuts" })).toBeVisible();
    expect(await widerThanTheScreen(page), screen).toEqual([]);
  }
});

test("an application's tabs each fit a phone's screen", async ({ page }) => {
  await page.goto("/applications?view=table");
  await page.getByRole("list", { name: "Applications" }).getByRole("listitem").filter({ hasText: "Ledgerly" }).getByRole("link").first().click();
  await expect(page).toHaveURL(/\/applications\/[^/?]+/);
  const tabs = page.getByRole("tablist", { name: "Application" }).getByRole("tab");
  await expect(tabs.first()).toBeVisible();
  const count = await tabs.count();
  expect(count).toBeGreaterThan(2);
  for (let index = 0; index < count; index++) {
    const tab = tabs.nth(index);
    const name = (await tab.textContent()) ?? String(index);
    await tab.click();
    await expect(tab).toHaveAttribute("aria-selected", "true");
    expect(await widerThanTheScreen(page), name).toEqual([]);
  }
});

test("buttons are big enough for a finger", async ({ page }) => {
  await page.goto("/jobs");
  // Every real button on the page (not the links in running text): 44px tall or more.
  const small = await page.evaluate(() =>
    [...document.querySelectorAll("main button")]
      // A switch is drawn small, with a tap area of 44px around it (toggle.tsx).
      .filter((button) => button.getAttribute("role") !== "switch" && /\bbg-(primary|input|danger-fill)\b/.test(button.className))
      .map((button) => ({ name: button.textContent?.trim() ?? "", height: Math.round(button.getBoundingClientRect().height) }))
      .filter((button) => button.height > 0 && button.height < 44),
  );
  expect(small).toEqual([]);
});

test("the sign-in page fits a phone's screen", async ({ browser }) => {
  const stranger = await browser.newContext({ ...devices["Pixel 7"], baseURL: `http://localhost:${APP_PORT}`, storageState: { cookies: [], origins: [] } });
  const page = await stranger.newPage();
  await page.goto("/login");
  await expect(page.getByRole("button", { name: "Sign in" })).toBeVisible();
  expect(await widerThanTheScreen(page)).toEqual([]);
  await stranger.close();
});

test("the tab bar goes to the places used most, and the menu holds the rest", { tag: "@smoke" }, async ({ page }) => {
  await page.goto("/");
  const tabs = page.getByRole("navigation", { name: "Shortcuts" });
  await expect(tabs.getByRole("link", { name: "Home" })).toHaveAttribute("aria-current", "page");
  await tabs.getByRole("link", { name: /^Applications/ }).click();
  await expect(page).toHaveURL(/\/applications/);
  await expect(tabs.getByRole("link", { name: /^Applications/ })).toHaveAttribute("aria-current", "page");

  const menu = tabs.getByRole("button", { name: "Menu" });
  await expect(menu).toHaveAttribute("aria-expanded", "false");
  await menu.click();
  await expect(menu).toHaveAttribute("aria-expanded", "true");
  const main = page.getByRole("navigation", { name: "Main" });
  await expect(main).toBeVisible();
  await expectAccessible(page);
  // Escape closes it, and focus goes back to the button that opened it.
  await page.keyboard.press("Escape");
  await expect(main).toBeHidden();
  await expect(menu).toBeFocused();

  // Going somewhere from the menu closes it.
  await menu.click();
  await main.getByRole("link", { name: "Settings" }).click();
  await expect(page).toHaveURL(/\/settings/);
  await expect(main).toBeHidden();

  // Tapping beside it closes it too.
  await menu.click();
  await page.mouse.click(380, 300);
  await expect(main).toBeHidden();
});

test("applications show as cards that open the application", { tag: "@smoke" }, async ({ page }) => {
  await page.goto("/applications?view=table");
  const cards = page.getByRole("list", { name: "Applications" });
  await expect(cards.getByRole("listitem").first()).toBeVisible();
  await expect(page.getByRole("table")).toHaveCount(0);
  const ledgerly = cards.getByRole("listitem").filter({ hasText: "Ledgerly" });
  await expect(ledgerly.getByRole("combobox", { name: /^Status of/ })).toBeVisible();
  await ledgerly.getByRole("link").first().click();
  await expect(page).toHaveURL(/\/applications\/[^/?]+/);
  expect(await widerThanTheScreen(page)).toEqual([]);
});

test("the apply session fills the screen, with its buttons in reach of a thumb", async ({ page }) => {
  await page.goto("/apply");
  await page.getByRole("button", { name: "Start applying" }).click();
  const session = page.getByRole("dialog", { name: "Apply" });
  await expect(session).toContainText("1 of 1");
  const box = (await session.boundingBox())!;
  const viewport = page.viewportSize()!;
  expect(Math.round(box.width)).toBe(viewport.width);
  expect(Math.round(box.height)).toBe(viewport.height);

  const applied = session.getByRole("button", { name: "I applied" });
  await expect(applied).toBeInViewport();
  expect((await applied.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  // No keyboard hints where there's no keyboard.
  await expect(session.getByRole("button", { name: /^Later/ }).locator("kbd")).toBeHidden();
  await expectAccessible(page);
  await session.getByRole("button", { name: /^Stop/ }).click();
  await expect(session).toBeHidden();
});

test("installing hunt as an app needs no sign-in and gives away nothing", async ({ browser }) => {
  // A browser that has never signed in, as an app installer's fetches are.
  const stranger = await browser.newContext({ baseURL: `http://localhost:${APP_PORT}`, storageState: { cookies: [], origins: [] } });
  const request = stranger.request;

  const manifest = await request.get("/manifest.webmanifest");
  expect(manifest.ok()).toBe(true);
  const body = await manifest.json();
  expect(body).toMatchObject({ name: "hunt", start_url: "/", display: "standalone" });
  expect(body.icons.map((icon: { sizes: string; purpose: string }) => `${icon.sizes} ${icon.purpose}`)).toEqual(["192x192 any", "512x512 any", "512x512 maskable"]);
  for (const icon of body.icons as { src: string }[]) {
    const response = await request.get(icon.src);
    expect(response.headers()["content-type"], icon.src).toBe("image/png");
  }

  // The service worker caches only the offline page.
  const worker = await request.get("/sw.js");
  expect(worker.ok()).toBe(true);
  expect(await worker.text()).toContain('const OFFLINE = "/offline.html"');
  const offline = await request.get("/offline.html");
  expect(offline.ok()).toBe(true);
  expect(await offline.text()).toContain("hunt can't be reached");

  // Everything else still asks for the password.
  const page = await stranger.newPage();
  await page.goto("/applications");
  await expect(page).toHaveURL(/\/login/);
  await stranger.close();
});

test("the signed-in page links the manifest and sets the phone's colours", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator('link[rel="manifest"]')).toHaveAttribute("href", "/manifest.webmanifest");
  await expect(page.locator('meta[name="theme-color"]').first()).toHaveAttribute("content", /^#/);
  await expect(page.locator('meta[name="viewport"]')).toHaveAttribute("content", /viewport-fit=cover/);
});
