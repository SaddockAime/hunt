import { expect, test } from "./test";

import { DEMO_USER, resetData, sql } from "./support";

// hunt: an application's whole journey, without Gmail. Its stages show
// across the top with their dates; a reply that came some other way and a
// follow-up the user sent themselves are logged by hand and land on the
// timeline; and the dashboard counts what's working by where a job was found.
test.beforeAll(resetData);

const application = async (company: string) =>
  (await sql<{ id: string; status: string; contactedAt: Date | null }>(`SELECT id, status, "contactedAt" FROM "Application" WHERE company = $1`, [company]))[0];
const record = async (id: string) => (await sql<{ kind: string; detail: { kind?: string; text?: string; summary?: string } | null }>(`SELECT kind, detail FROM "ApplicationEvent" WHERE "applicationId" = $1 ORDER BY at`, [id]));

test("logs a reply by hand, offers the status it leads to, and shows it on the timeline", { tag: "@smoke" }, async ({ page }) => {
  const kestrel = await application("Kestrel Maps");
  expect(kestrel.status).toBe("SENT");
  await page.goto(`/applications/${kestrel.id}`);

  const journey = page.getByRole("region", { name: "Journey" });
  await expect(journey.getByRole("listitem")).toHaveCount(5);
  await expect(journey.getByRole("listitem").filter({ hasText: "Sent" })).toHaveAttribute("aria-current", "step");
  await expect(journey.getByRole("listitem").filter({ hasText: "Interview" })).toContainText("not yet");

  await journey.getByRole("button", { name: "They replied" }).click();
  const dialog = page.getByRole("dialog", { name: "They replied" });
  const reply = "Hi Jane, thanks for applying. Could we talk next week about the role? What is your notice period?";
  await dialog.getByRole("textbox", { name: /What they wrote/ }).fill(reply);
  // The AI model says what it is; the user can still choose otherwise.
  await dialog.getByRole("button", { name: "Read it for me" }).click();
  await expect(dialog.getByRole("status")).toContainText("Invites you to a 45-minute call next week");
  await expect(dialog.getByRole("combobox", { name: "What was it?" })).toHaveValue("INTERVIEW");
  await dialog.getByRole("button", { name: "Log reply" }).click();

  // Logged, and nothing moved on its own.
  await expect(dialog).toContainText("Logged. Move this application to Interview?");
  expect((await application("Kestrel Maps")).status).toBe("SENT");
  expect(await record(kestrel.id)).toMatchObject([{ kind: "REPLY_LOGGED", detail: { kind: "INTERVIEW", text: reply } }]);
  expect((await application("Kestrel Maps")).contactedAt).not.toBeNull();

  await dialog.getByRole("button", { name: "Move to Interview" }).click();
  await expect(dialog).toHaveCount(0);
  await expect.poll(async () => (await application("Kestrel Maps")).status).toBe("INTERVIEW");
  await expect(journey.getByRole("listitem").filter({ hasText: "Interview" })).toHaveAttribute("aria-current", "step");

  // On the timeline, with the AI's line; and it can be taken out again.
  await page.goto(`/applications/${kestrel.id}?tab=notes`);
  const timeline = page.getByRole("list", { name: "Notes and activity" });
  const line = timeline.getByRole("listitem").filter({ hasText: "They replied: an interview invitation" });
  await expect(line).toContainText("Invites you to a 45-minute call next week");
  await line.getByRole("button", { name: /^Remove/ }).click();
  await expect(line).toHaveCount(0);
  expect(await record(kestrel.id)).toEqual([]);
  expect((await application("Kestrel Maps")).contactedAt).toBeNull();
});

test("“I followed up” goes on the record and restarts “Quiet for”", async ({ page }) => {
  const [sent] = await sql<{ id: string; company: string }>(`SELECT id, company FROM "Application" WHERE status = 'SENT' AND "archivedAt" IS NULL ORDER BY "sentAt" LIMIT 1`);
  await page.goto(`/applications/${sent.id}`);
  await page.getByRole("region", { name: "Journey" }).getByRole("button", { name: "I followed up" }).click();
  await expect(page.getByText("Noted. “Quiet for” starts again from today.")).toBeVisible();
  expect((await record(sent.id)).map((event) => event.kind)).toEqual(["FOLLOW_UP_SENT"]);
  expect((await application(sent.company)).contactedAt).not.toBeNull();

  await page.goto(`/applications/${sent.id}?tab=notes`);
  await expect(page.getByRole("list", { name: "Notes and activity" })).toContainText("You followed up");

  // A draft has nothing to log.
  const draft = await application("Brightline Transit");
  await page.goto(`/applications/${draft.id}`);
  await expect(page.getByRole("region", { name: "Journey" }).getByRole("listitem").first()).toHaveAttribute("aria-current", "step");
  await expect(page.getByRole("button", { name: "They replied" })).toHaveCount(0);
});

test("the dashboard counts what's working by where a job was found", async ({ page }) => {
  const [oaken] = await sql<{ id: string }>(`SELECT id FROM "Application" WHERE company = 'Oaken Studio'`);
  await sql(`INSERT INTO "Posting" ("userId", id, source, "externalId", title, company, "applicationId", "updatedAt") VALUES (${DEMO_USER}, 'e2e-working', 'JSEARCH', 'e2e-working', 'Design Systems Lead', 'Oaken Studio', $1, now())`, [oaken.id]);
  await page.goto("/?period=all");
  const card = page.getByRole("region", { name: "What's working" });
  await expect(card.getByRole("columnheader").first()).toHaveText("Found on");
  await expect(card.getByRole("row").filter({ hasText: "JSearch" })).toContainText("1");
  await expect(card.getByRole("row").filter({ hasText: "Added by hand" })).toBeVisible();

  await card.getByRole("radio", { name: "Who started it" }).click();
  await expect(card.getByRole("row").filter({ hasText: "Started by you" })).toBeVisible();
  await card.getByRole("radio", { name: "How you sent it" }).click();
  await expect(card.getByRole("columnheader").first()).toHaveText("Sent");
});
