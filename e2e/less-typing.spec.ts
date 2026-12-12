import { expect, test } from "@playwright/test";

import { fakeStartupRequests, fillPosting, lastPrompt, resetData, sql } from "./support";

// hunt: less typing. Answers that forms ask for every time are written once
// and copied where the user applies; the day to apply by is kept, changed on
// the application and shown on the calendar; a posting whose page is gone is
// said so before time is spent on it; Positions says when a posting closes;
// and a second application to a company says what was sent there before.
test.beforeAll(resetData);

const application = async (company: string) =>
  (await sql<{ id: string; deadline: Date | null }>(`SELECT id, deadline FROM "Application" WHERE company = $1`, [company]))[0];
/** A day that many days from today, as "2026-10-15" (UTC, as closing days are kept). */
const dayFromNow = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);

test("writes the usual answers once, copies them where you apply, and drafts a form's other answers from them", { tag: "@smoke" }, async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("/profile?section=answers");
  await expect(page.getByText(/Don't keep ID, passport or bank numbers here/)).toBeVisible();
  await page.getByRole("button", { name: "+ Add the usual questions" }).click();
  const list = page.getByRole("list", { name: "Answers for forms" });
  await expect(list.getByRole("listitem")).toHaveCount(5);
  await expect(list.getByRole("textbox", { name: "Question 1" })).toHaveValue("Salary expectation");
  // Once they're all there, the button has nothing left to add.
  await expect(page.getByRole("button", { name: "+ Add the usual questions" })).toHaveCount(0);

  await list.getByRole("textbox", { name: "Answer 1: Salary expectation" }).fill("EUR 82,000 a year");
  await list.getByRole("textbox", { name: /^Answer 2: Notice period/ }).fill("One month");
  await list.getByRole("textbox", { name: "Question 1" }).focus();
  await expect.poll(async () => (await sql<{ answer: string }>(`SELECT answer FROM "Answer" WHERE answer <> '' ORDER BY sort`)).map((row) => row.answer)).toEqual(["EUR 82,000 a year", "One month"]);

  // On the application, where the documents go out: only the answered ones, one click each.
  const ledgerly = await application("Ledgerly");
  await page.goto(`/applications/${ledgerly.id}`);
  await page.getByRole("button", { name: /^Show how you fit/ }).click();
  const ready = page.getByRole("dialog", { name: "How you fit" }).getByRole("region", { name: "Ready to send" });
  const chips = ready.getByRole("list", { name: "Copy a saved answer" });
  await expect(chips.getByRole("listitem")).toHaveCount(2);
  await chips.getByRole("button", { name: "Copy Salary expectation" }).click();
  await expect(chips.getByRole("button", { name: "Salary expectation copied" })).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe("EUR 82,000 a year");

  // What the form asks besides: the AI drafts each answer, with the saved ones at hand. Nothing is saved or sent on.
  await ready.getByRole("button", { name: /Paste its questions/ }).click();
  await ready.getByRole("textbox", { name: "The form's questions" }).fill("What salary do you expect?\nWhy do you want to work with us?");
  await ready.getByRole("button", { name: "Draft answers" }).click();
  const drafts = ready.getByRole("list", { name: "Draft answers" });
  await expect(drafts.getByRole("listitem")).toHaveCount(2, { timeout: 20_000 });
  await expect(drafts.getByRole("listitem").first()).toContainText("What salary do you expect?");
  await expect(drafts.getByRole("listitem").first()).toContainText("EUR 82,000 a year");
  expect(await lastPrompt()).toContain("Notice period or earliest start date: One month");
  await drafts.getByRole("button", { name: "Copy answer 2" }).click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe("Because I've built design systems for payments teams.");

  // The same answers in the apply session.
  await page.goto("/apply");
  await page.getByRole("button", { name: "Start applying" }).click();
  const card = page.getByRole("dialog", { name: "Apply" }).getByRole("article", { name: "Ledgerly, Senior Product Designer" });
  await expect(card.getByRole("button", { name: "Copy Notice period or earliest start date" })).toBeVisible();
});

test("keeps the day to apply by, which the user can change, and shows it on the calendar", async ({ page }) => {
  const ledgerly = await application("Ledgerly");
  expect(ledgerly.deadline).not.toBeNull();
  await page.goto(`/applications/${ledgerly.id}`);
  await page.getByRole("button", { name: /^Show how you fit/ }).click();
  const ready = page.getByRole("dialog", { name: "How you fit" }).getByRole("region", { name: "Ready to send" });
  await expect(ready.getByText(/^Apply by /)).toBeVisible();

  const day = dayFromNow(2);
  await ready.getByRole("button", { name: "Change date" }).click();
  await ready.getByLabel("Apply by").fill(day);
  await ready.getByRole("button", { name: "Save date" }).click();
  await expect(ready.getByRole("button", { name: "Change date" })).toBeVisible();
  await expect.poll(async () => (await application("Ledgerly")).deadline?.toISOString().slice(0, 10)).toBe(day);

  // The dashboard's calendar has it as an all-day row that opens the application.
  await page.goto(`/?date=${day}`);
  const calendar = page.getByRole("region", { name: "Calendar" });
  await expect(calendar.getByRole("button", { name: /1 closing date/ }).first()).toBeVisible();
  await expect(calendar.getByRole("link", { name: /Apply by · Senior Product Designer · Ledgerly/ })).toHaveAttribute("href", `/applications/${ledgerly.id}`);

  // Without a closing date, it leaves the calendar.
  await page.goto(`/applications/${ledgerly.id}`);
  await page.getByRole("button", { name: /^Show how you fit/ }).click();
  await ready.getByRole("button", { name: "Change date" }).click();
  await ready.getByRole("button", { name: "No closing date" }).click();
  await expect(ready.getByText("No closing date saved.")).toBeVisible();
  await expect.poll(async () => (await application("Ledgerly")).deadline).toBeNull();
  await page.goto(`/?date=${day}`);
  await expect(calendar.getByRole("link", { name: /Apply by · Senior Product Designer · Ledgerly/ })).toHaveCount(0);
});

test("says in the apply session when the posting's page is gone, asking politely and only where the site allows", async ({ page }) => {
  const ledgerly = await application("Ledgerly");
  const open = async () => {
    await page.goto("/apply");
    await page.getByRole("button", { name: "Start applying" }).click();
    return page.getByRole("dialog", { name: "Apply" }).getByRole("article", { name: "Ledgerly, Senior Product Designer" });
  };
  const asked = async (url: string) => (await fakeStartupRequests()).filter((request) => request.url === url);

  // A page that's gone: said before the user spends time on it.
  const gone = "https://quayjobs.example/jobs/service-designer";
  await sql(`UPDATE "Application" SET "postingUrl" = $2 WHERE id = $1`, [ledgerly.id, gone]);
  let card = await open();
  await expect(card.getByText("This posting may have closed.")).toBeVisible();
  await expect(card).toContainText("The posting's page is gone (the site answered 404).");
  // One request, under hunt's own name; coming back to it doesn't ask again.
  card = await open();
  await expect(card.getByText("This posting may have closed.")).toBeVisible();
  const requests = await asked(gone);
  expect(requests).toHaveLength(1);
  expect(requests[0].userAgent).toMatch(/hunt\/[\w.-]+; \+https:\/\/github\.com\/SaddockAime\/hunt\//);

  // A page that answers and says nothing of the kind: no word about it.
  const there = "https://quayjobs.example/jobs/senior-product-designer";
  await sql(`UPDATE "Application" SET "postingUrl" = $2 WHERE id = $1`, [ledgerly.id, there]);
  card = await open();
  await expect.poll(async () => (await asked(there)).length).toBe(1);
  await expect(card.getByText("This posting may have closed.")).toHaveCount(0);

  // A page the site's robots.txt keeps hunt out of is never asked for.
  const keptOut = "https://quayjobs.example/members/senior-product-designer";
  await sql(`UPDATE "Application" SET "postingUrl" = $2 WHERE id = $1`, [ledgerly.id, keptOut]);
  card = await open();
  await expect(card.getByRole("button", { name: "I applied" })).toBeVisible();
  await page.waitForLoadState("networkidle");
  expect(await asked(keptOut)).toHaveLength(0);
  await expect(card.getByText("This posting may have closed.")).toHaveCount(0);
});

test("says when a posting closes in Positions, and sorts by it", async ({ page }) => {
  await page.goto("/jobs");
  await page.getByRole("search", { name: "Search postings" }).getByRole("button", { name: "Search" }).click();
  await expect(page).toHaveURL(/\/jobs\?found=c/);
  const list = page.getByRole("list", { name: "Postings" });
  await expect(list.getByRole("listitem")).toHaveCount(3);
  // The fake source gives no closing day; one is set as a source's own would be, three days out, on the posting listed last.
  const rows = await sql<{ id: string; title: string }>(`SELECT id, title FROM "Posting"`);
  const lastListed = (await list.getByRole("listitem").last().textContent()) ?? "";
  const target = rows.filter((row) => lastListed.includes(row.title)).sort((one, other) => other.title.length - one.title.length)[0];
  expect(target).toBeTruthy();
  await sql(`UPDATE "Posting" SET "closesAt" = $2::date WHERE id = $1`, [target.id, dayFromNow(3)]);

  await page.goto("/jobs");
  await page.getByRole("button", { name: /^Sort: / }).click();
  await page.getByRole("menuitemradio", { name: "Closing soonest" }).click();
  await expect(page).toHaveURL(/sort=closing/);
  await expect(list.getByRole("listitem").first()).toContainText(target.title);
  // Three days out, give or take the hours between UTC and the zone the page is shown in.
  await expect(list.getByRole("listitem").first()).toContainText(/Closes in [234] days/);
});

test("says what was already sent to a company, before a second application there is written", async ({ page }) => {
  const ledgerly = await application("Ledgerly");
  // Nothing went to Ledgerly yet: the review says nothing.
  const read = async () => {
    await page.goto("/new?fresh=1");
    await fillPosting(page, "Ledgerly: Senior Product Designer, Payments\nAmsterdam (hybrid) · €75,000–€90,000\n\n- 5+ years of product design\n- Strong prototyping skills in Figma");
    await page.getByRole("button", { name: "Read the posting" }).click();
    await expect(page.getByRole("heading", { name: "What I read from the posting" })).toBeVisible();
  };
  const note = page.getByRole("note").filter({ hasText: "You applied to" });
  await read();
  await page.waitForLoadState("networkidle");
  await expect(note).toHaveCount(0);

  // Once one went out, the next one to the same company says so, with a way to open it.
  await sql(`UPDATE "Application" SET status = 'SENT', "sentAt" = now() WHERE id = $1`, [ledgerly.id]);
  await read();
  await expect(note).toContainText(/You applied to Ledgerly for Senior Product Designer on \d{1,2} \w{3} \d{4}\./);
  await expect(note).toContainText("Make sure this isn't the same job twice.");
  await expect(note.getByRole("link", { name: /Open it/ })).toHaveAttribute("href", `/applications/${ledgerly.id}`);
});
