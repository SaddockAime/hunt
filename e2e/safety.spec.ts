import { expect, test } from "@playwright/test";

import { fakeStartupRequests, fillPosting, resetData, sql } from "./support";

// hunt's safety check: a posting that asks for money is called a likely scam
// from New application to Mark as sent, and a company can be kept out for
// good. "Check this employer" reads a site the fake job sources serve, and
// asks them for its registration date: no test goes to a real website.
test.beforeAll(resetData);

const SCAM = `Ledgerly: Senior Product Designer, Payments
Amsterdam (hybrid) · €75,000–€90,000

What we're looking for
- 5+ years of product design
- Strong prototyping skills in Figma

How to apply
Shortlisted candidates must pay a registration fee of 20 EUR before the interview.
Send a copy of your passport and your bank details on WhatsApp.`;

test("calls a posting that asks for money a likely scam, and asks before it's marked as sent", { tag: "@smoke" }, async ({ page }) => {
  await page.goto("/new?fresh=1");
  await fillPosting(page, SCAM);
  await page.getByRole("button", { name: "Read the posting" }).click();
  await expect(page.getByRole("heading", { name: "What I read from the posting" })).toBeVisible();

  const notice = page.getByRole("region", { name: "Safety check" });
  await expect(notice).toContainText("Likely a scam");
  await expect(notice).toContainText("Don't pay anything");
  await expect(notice).toContainText("“Shortlisted candidates must pay a registration fee of 20 EUR before the interview.”");
  // Looking the employer up is one press away, and sends nothing until then.
  await expect(page.getByRole("region", { name: "Employer check" }).getByRole("button", { name: "Check this employer" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Employer check" })).toContainText("Nothing about you is sent");

  await page.getByRole("button", { name: "Write resume and letter" }).first().click();
  await page.waitForURL(/\/applications\/c/, { timeout: 30_000 });
  await expect(page.getByRole("article", { name: "Resume" })).toBeVisible({ timeout: 30_000 });

  // Ready to send says it again, where the documents go out: in the Fit column, which opens from its rail at this width.
  await page.getByRole("button", { name: /^Show how you fit/ }).click();
  const ready = page.getByRole("dialog", { name: "How you fit" }).getByRole("region", { name: "Ready to send" });
  await expect(ready.getByRole("region", { name: "Safety check" })).toContainText("Likely a scam");

  await ready.getByRole("button", { name: "Mark as sent" }).click();
  await page.getByRole("menuitem").first().click();
  const dialog = page.getByRole("alertdialog", { name: "This posting looks like a scam" });
  await expect(dialog).toBeVisible();
  // Nothing is recorded until the user says they checked.
  const id = page.url().match(/applications\/([^/?]+)/)![1];
  expect((await sql<{ status: string }>(`SELECT status FROM "Application" WHERE id = '${id}'`))[0].status).toBe("DRAFT");
  await dialog.getByRole("button", { name: "Cancel" }).click();
  expect((await sql<{ status: string }>(`SELECT status FROM "Application" WHERE id = '${id}'`))[0].status).toBe("DRAFT");

  await ready.getByRole("button", { name: "Mark as sent" }).click();
  await page.getByRole("menuitem").first().click();
  await page.getByRole("alertdialog").getByRole("button", { name: "I've checked, mark as sent" }).click();
  await expect.poll(async () => (await sql<{ status: string }>(`SELECT status FROM "Application" WHERE id = '${id}'`))[0].status).toBe("SENT");
});

test("never shows a company again, until it's unblocked in Settings", async ({ page }) => {
  await page.goto("/jobs");
  await page.getByRole("search", { name: "Search postings" }).getByRole("button", { name: "Search" }).click();
  await expect(page).toHaveURL(/\/jobs\?found=c/);
  const list = page.getByRole("list", { name: "Postings" });
  await expect(list.getByRole("listitem")).toHaveCount(3);
  // An ordinary posting: the check says what it is and isn't.
  await expect(page.getByRole("region", { name: "Safety check" })).toContainText("No warning signs found");

  await list.getByRole("button", { name: /^Product Designer, Logistics/ }).click();
  await page.getByRole("button", { name: "Never show this company" }).click();
  const dialog = page.getByRole("alertdialog", { name: "Never show Harbour Freight?" });
  await dialog.getByRole("button", { name: "Never show it" }).click();
  await expect(page.getByText("You won't see Harbour Freight again. Unblock it in Settings → Job search.")).toBeVisible();
  await expect(list.getByRole("button", { name: /^Product Designer, Logistics/ })).toHaveCount(0);
  await expect(list.getByRole("listitem")).toHaveCount(2);

  // Searching again finds it again: it arrives dismissed.
  // (The search is kept, so its form is folded: Search runs it again.)
  await page.goto("/jobs");
  await page.getByRole("region", { name: "Search" }).getByRole("button", { name: "Search", exact: true }).click();
  await expect(page.getByRole("region", { name: "Search" }).getByText(/^Searched today at \d\d:\d\d/)).toBeVisible();
  await expect(page.getByRole("list", { name: "Postings" }).getByRole("button", { name: /^Senior Product Designer, Payments/ })).toBeVisible();
  await expect(page.getByRole("list", { name: "Postings" }).getByRole("button", { name: /^Product Designer, Logistics/ })).toHaveCount(0);
  expect((await sql<{ dismissed: boolean }>(`SELECT "dismissedAt" IS NOT NULL AS dismissed FROM "Posting" WHERE company = 'Harbour Freight'`)).every((row) => row.dismissed)).toBe(true);

  await page.goto("/settings?section=jobs");
  const blocked = page.getByRole("list", { name: "Blocked companies" });
  await expect(blocked.getByRole("listitem")).toHaveText(["Harbour FreightUnblock"]);
  await page.getByRole("button", { name: "Unblock Harbour Freight" }).click();
  await expect(page.getByText("Unblocked. Its postings can show up again.")).toBeVisible();
  await expect(blocked).toHaveCount(0);
  expect((await sql(`SELECT id FROM "BlockedCompany"`)).length).toBe(0);
});

const REAL = `Portside: Senior Product Designer, Payments
Rotterdam · €75,000–€90,000

What we're looking for
- 5+ years of product design
- Strong prototyping skills in Figma

Send your application to jobs@portside.example.`;

test("looks the employer up on its own site when asked, politely", async ({ page }) => {
  await page.goto("/new?fresh=1");
  await fillPosting(page, REAL);
  await page.getByRole("button", { name: "Read the posting" }).click();
  await expect(page.getByRole("heading", { name: "What I read from the posting" })).toBeVisible();

  const before = (await fakeStartupRequests()).length;
  const panel = page.getByRole("region", { name: "Employer check" });
  await panel.getByRole("button", { name: "Check this employer" }).click();
  // The site the address to write to is on, in its own words, and how long it has existed.
  await expect(panel.getByRole("link", { name: /^portside\.example/ })).toHaveAttribute("href", "https://portside.example");
  await expect(panel).toContainText("from the address the posting gives to write to");
  await expect(panel).toContainText("Portside: software for harbours");
  await expect(panel).toContainText("Planning tools for port operators.");
  await expect(panel).toContainText("since 2016, with a team of forty");
  await expect(panel).toContainText("Web address registered in April 2016.");
  await expect(panel).toContainText("portside.example has been registered since 2016");
  await expect(panel).toContainText("It can't prove an employer is real.");

  // robots.txt first, then one page at a time, as hunt; /careers is off limits there, so it isn't read.
  const asked = (await fakeStartupRequests()).slice(before);
  expect(asked.map((request) => request.url)).toEqual(["https://portside.example/robots.txt", "https://portside.example/", "https://portside.example/about"]);
  expect(asked.every((request) => /hunt\/[\w.-]+; \+https:\/\/github\.com\/SaddockAime\/hunt\//.test(request.userAgent))).toBe(true);

  // Kept for a month: asking again reads nothing new.
  await page.reload();
  await expect(page.getByRole("heading", { name: "What I read from the posting" })).toBeVisible();
  await page.getByRole("region", { name: "Employer check" }).getByRole("button", { name: "Check this employer" }).click();
  await expect(page.getByRole("region", { name: "Employer check" })).toContainText("Portside: software for harbours");
  expect((await fakeStartupRequests()).length).toBe(before + asked.length);
});
