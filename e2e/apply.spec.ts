import { expect, test } from "./test";

import { resetData, sql } from "./support";

// hunt's apply queue and its record. "To apply" lists the approved drafts
// that have their documents; its session goes through them one at a time,
// and "I applied" records the user's own send, with how. hunt sends nothing
// anywhere in it. An app connected to hunt can only say an application was
// sent: the user answers on the dashboard and on the application.
test.beforeAll(resetData);

const application = async (company: string) => (await sql<{ id: string; status: string; sentVia: string | null }>(`SELECT id, status, "sentVia" FROM "Application" WHERE company = $1`, [company]))[0];
const record = async (id: string) => (await sql<{ kind: string }>(`SELECT kind FROM "ApplicationEvent" WHERE "applicationId" = $1 ORDER BY kind`, [id])).map((row) => row.kind);

test("goes through the drafts ready to send, and records “I applied” as the user's own send", { tag: "@smoke" }, async ({ page }) => {
  const ledgerly = await application("Ledgerly");
  await page.goto("/");
  // The sidebar says how many wait: Ledgerly has its documents, Brightline Transit has none yet.
  await expect(page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: /^To apply/ })).toContainText("1");
  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: /^To apply/ }).click();
  await expect(page.getByRole("heading", { level: 1, name: "To apply" })).toBeVisible();
  await expect(page.getByText(/Nothing goes out without your click/)).toBeVisible();

  const ready = page.getByRole("region", { name: "Ready to apply" });
  await expect(ready.getByRole("listitem")).toHaveCount(1);
  await expect(ready.getByRole("listitem")).toContainText("Ledgerly · Senior Product Designer");
  await expect(ready.getByRole("listitem")).toContainText("5 of 7 covered");
  await expect(ready).toContainText("One more draft has no resume or cover letter yet, so it isn't listed.");

  await page.getByRole("button", { name: "Start applying" }).click();
  const session = page.getByRole("dialog", { name: "Apply" });
  await expect(session).toContainText("1 of 1");
  await expect(session).toContainText("hunt never fills in or sends anything there");
  await expect(session.getByRole("list", { name: "What to expect on their site" })).toBeVisible();
  const card = session.getByRole("article", { name: "Ledgerly, Senior Product Designer" });
  await expect(card.getByRole("link", { name: /Resume PDF/ })).toBeVisible();
  await expect(card.getByRole("link", { name: /Cover letter PDF/ })).toBeVisible();
  await expect(card.getByRole("button", { name: "Copy Name" })).toBeVisible();
  // Nothing is recorded by looking.
  expect((await application("Ledgerly")).status).toBe("DRAFT");

  await card.getByRole("button", { name: "I applied" }).click();
  await page.getByRole("menuitem", { name: "On their site or a job portal" }).click();
  await expect(session.getByRole("status")).toHaveText("Recorded: you sent this to Ledgerly yourself on their site or a job portal. hunt sent nothing.");
  await expect(session).toContainText("That's all of them. 1 sent by you, 0 left for later, 0 archived.");
  await expect.poll(async () => (await application("Ledgerly")).status).toBe("SENT");
  expect((await application("Ledgerly")).sentVia).toBe("PORTAL");
  expect(await record(ledgerly.id)).toEqual(["APPROVED", "SENT_CONFIRMED"]);

  await session.getByRole("button", { name: "Close" }).click();
  await expect(ready).toContainText("Nothing is waiting to go out.");

  // Its timeline says who sent it, and how.
  await page.goto(`/applications/${ledgerly.id}?tab=notes`);
  await expect(page.getByRole("list", { name: "Notes and activity" })).toContainText("You said you sent it on their site or a job portal. hunt sent nothing");

  // "Where I applied": everything sent, whatever came of it, and the same as a file.
  await page.goto("/applications?view=list");
  await page.getByRole("button", { name: /^Where I applied/ }).click();
  await expect(page).toHaveURL(/sent=1/);
  const rows = page.getByRole("table").getByRole("row");
  await expect(rows.filter({ hasText: "Ledgerly" })).toContainText("On their site");
  await expect(rows.filter({ hasText: "Brightline Transit" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Download as CSV" })).toBeVisible();
  const csv = await page.request.get("/api/applied");
  expect(csv.headers()["content-type"]).toBe("text/csv; charset=utf-8");
  expect(csv.headers()["content-disposition"]).toMatch(/hunt-applied-\d{4}-\d{2}-\d{2}\.csv/);
  const text = await csv.text();
  expect(text).toContain("Company,Role,Sent on,How,Link,Status,Last change");
  expect(text).toMatch(/Ledgerly,Senior Product Designer,\d{4}-\d{2}-\d{2},On their site,[^,]*,Sent,\d{4}-\d{2}-\d{2}/);
  expect(text).not.toContain("Brightline Transit");
});

test("an app's “sent” waits for the user's answer, on the dashboard and on the application", async ({ page }) => {
  const brightline = await application("Brightline Transit");
  const suggest = () => sql(`INSERT INTO "ApplicationEvent" (id, "applicationId", kind, detail) VALUES ($1, $2, 'SENT_SUGGESTED', '{"status":"SENT","by":""}')`, [`e2e-${Date.now()}`, brightline.id]);
  await suggest();

  await page.goto("/");
  const needs = page.getByRole("region", { name: "Needs you" });
  const row = needs.getByRole("listitem").first();
  await expect(row).toContainText("Brightline Transit");
  await expect(row).toContainText("An app connected to hunt says you sent this. Did you?");
  await row.getByRole("link", { name: /^Confirm/ }).click();

  const notice = page.getByRole("region", { name: "Did you send this application?" });
  await expect(notice).toContainText("Nothing has changed yet: only you can say it was sent.");
  expect((await application("Brightline Transit")).status).toBe("DRAFT");

  // No: it's gone, and nothing changed.
  await notice.getByRole("button", { name: "No, I didn’t" }).click();
  await expect(notice).toHaveCount(0);
  expect((await application("Brightline Transit")).status).toBe("DRAFT");
  expect(await record(brightline.id)).toEqual([]);

  // Yes: it's the user's own send, with how.
  await suggest();
  await page.reload();
  await notice.getByRole("button", { name: "Yes, I sent it" }).click();
  await page.getByRole("menuitem", { name: "By email" }).click();
  await expect(notice).toHaveCount(0);
  await expect.poll(async () => (await application("Brightline Transit")).status).toBe("SENT");
  expect((await application("Brightline Transit")).sentVia).toBe("EMAIL");
  expect(await record(brightline.id)).toEqual(["APPROVED", "SENT_CONFIRMED"]);
});
