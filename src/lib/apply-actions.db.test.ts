import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

import { MockProvider } from "@/lib/ai/providers/mock";
import { DEFAULT_FOLLOW_UP_TEMPLATE } from "@/lib/follow-up-template";
import { messageDraftSchema } from "@/lib/message-draft";
import { saveSettings } from "@/lib/settings-data";
import { createTestClient, resetDatabase } from "@/test/db";

import { answerFormQuestions, checkPostingOpen, draftFollowUpFromTemplate, lookUpAppliedBefore, saveDeadline } from "./apply-actions";

const db = vi.hoisted(() => ({ client: undefined as ReturnType<typeof createTestClient> | undefined }));
vi.mock("@/lib/prisma", async () => {
  const { createTestClient } = await import("@/test/db");
  db.client = createTestClient();
  return { prisma: db.client };
});
vi.mock("@/lib/auth/session", () => ({
  getSession: async () => ({ persistent: false, issuedAt: new Date(), expiresAt: new Date(Date.now() + 60_000) }),
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
const ai = vi.hoisted(() => ({ provider: undefined as unknown, ready: true }));
vi.mock("@/lib/ai", () => ({ getAiProvider: async () => ai.provider }));
vi.mock("@/lib/ai/config", () => ({ isAiConfigured: async () => ai.ready }));
vi.mock("@/lib/ai/task-options", () => ({ loadTaskOptions: async () => ({ creativity: "BALANCED", strict: true, language: null }) }));
vi.mock("@/lib/time-zone", () => ({ userTimeZone: async () => "Africa/Kigali", lastKnownTimeZone: async () => "Africa/Kigali" }));
const site = vi.hoisted(() => ({ checkStillOpen: vi.fn() }));
vi.mock("@/lib/still-open", () => ({ checkStillOpen: site.checkStillOpen }));

const prisma = () => db.client!;
const application = (id = "sent") => prisma().application.findUniqueOrThrow({ where: { id } });

beforeEach(async () => {
  await resetDatabase(prisma());
  ai.ready = true;
  ai.provider = new MockProvider({ reply: () => ({ answers: [{ question: "What is your notice period?", answer: "One month." }] }) });
  site.checkStillOpen.mockReset().mockResolvedValue({ state: "open" });
  await prisma().profileField.create({ data: { key: "name", value: "Jane Doe" } });
  await prisma().application.createMany({
    data: [
      { id: "sent", company: "Ledgerly", role: "Backend Engineer", status: "SENT", furthestStage: "SENT", sentAt: new Date("2026-11-02T09:00:00Z"), postingUrl: "https://ledgerly.example/jobs/1", postingText: "Ledgerly: Backend Engineer\n\nWe build ledgers." },
      { id: "draft", company: "Ledgerly", role: "Platform Engineer", deadline: new Date("2026-12-20T00:00:00Z") },
    ],
  });
});
afterAll(() => prisma().$disconnect());

describe("the day to apply by (hunt)", () => {
  it("is set, changed and cleared on the application", async () => {
    expect(await saveDeadline({ id: "draft", deadline: "2027-01-15" })).toEqual({ ok: true, data: { deadline: "2027-01-15" } });
    expect((await application("draft")).deadline).toEqual(new Date("2027-01-15T00:00:00Z"));
    expect(await saveDeadline({ id: "draft", deadline: "" })).toEqual({ ok: true, data: { deadline: null } });
    expect((await application("draft")).deadline).toBeNull();
  });

  it("refuses what isn't a day, and an application that's gone", async () => {
    expect(await saveDeadline({ id: "draft", deadline: "next week" })).toMatchObject({ ok: false });
    expect(await saveDeadline({ id: "draft", deadline: "2027-02-31" })).toMatchObject({ ok: false });
    expect(await saveDeadline({ id: "missing", deadline: "2027-01-15" })).toEqual({ ok: false, error: "That application no longer exists." });
    expect((await application("draft")).deadline).toEqual(new Date("2026-12-20T00:00:00Z"));
  });
});

describe("“Still open?” (hunt)", () => {
  it("asks the saved link's page, and nothing without a link", async () => {
    site.checkStillOpen.mockResolvedValue({ state: "closed", why: "The posting's page is gone." });
    expect(await checkPostingOpen({ id: "sent" })).toEqual({ ok: true, data: { state: "closed", why: "The posting's page is gone." } });
    expect(site.checkStillOpen).toHaveBeenCalledWith("https://ledgerly.example/jobs/1");

    expect(await checkPostingOpen({ id: "draft" })).toEqual({ ok: true, data: null });
    await prisma().application.update({ where: { id: "draft" }, data: { postingUrl: "ftp://files.example/job" } });
    expect(await checkPostingOpen({ id: "draft" })).toEqual({ ok: true, data: null });
    expect(site.checkStillOpen).toHaveBeenCalledTimes(1);
    expect(await checkPostingOpen({ id: "missing" })).toMatchObject({ ok: false });
  });
});

describe("“You applied there before” (hunt)", () => {
  it("says what was sent to a company, and nothing for one never written to", async () => {
    expect(await lookUpAppliedBefore({ company: "Ledgerly GmbH" })).toEqual({ ok: true, data: { line: "You applied to Ledgerly GmbH for Backend Engineer on 2 Nov 2026.", latestId: "sent" } });
    expect(await lookUpAppliedBefore({ company: "Northwind" })).toEqual({ ok: true, data: { line: "", latestId: null } });
    expect(await lookUpAppliedBefore({ company: "  " })).toEqual({ ok: true, data: { line: "", latestId: null } });
  });
});

describe("a follow-up without AI (hunt)", () => {
  it("fills the default template in for the application and keeps it as a draft, sending nothing", async () => {
    ai.ready = false;
    const result = await draftFollowUpFromTemplate({ id: "sent" });
    if (!result.ok) throw new Error(result.error);
    expect(result.data).toMatchObject({ kind: "follow-up", to: "", subject: "Following up on my application: Backend Engineer", writtenWith: "hunt-follow-up-template@1" });
    expect(result.data.body).toContain("I applied for the Backend Engineer position at Ledgerly on 2 November 2026 and wanted to follow up.");
    expect(result.data.body.endsWith("Kind regards,\nJane Doe")).toBe(true);
    const kept = await application();
    expect(messageDraftSchema.parse(kept.messageDraft)).toEqual(result.data);
    // Only a draft: nothing is recorded as sent, and "Quiet for" isn't restarted.
    expect(kept.contactedAt).toBeNull();
    expect(await prisma().applicationEvent.count()).toBe(0);
  });

  it("uses the user's own template from Settings, and the default again once that's cleared", async () => {
    await saveSettings({ followUpTemplate: "Hello,\n\nAny news about {role} at {company}? I wrote on {date}.\n\n{name}" });
    const own = await draftFollowUpFromTemplate({ id: "sent" });
    expect(own.ok && own.data.body).toBe("Hello,\n\nAny news about Backend Engineer at Ledgerly? I wrote on 2 November 2026.\n\nJane Doe");
    await saveSettings({ followUpTemplate: null });
    const back = await draftFollowUpFromTemplate({ id: "sent" });
    expect(back.ok && back.data.body.startsWith(DEFAULT_FOLLOW_UP_TEMPLATE.split("\n")[0])).toBe(true);
  });

  it("is only for an application that went out", async () => {
    expect(await draftFollowUpFromTemplate({ id: "draft" })).toMatchObject({ ok: false, error: expect.stringContaining("Mark it as sent first") });
    expect(await draftFollowUpFromTemplate({ id: "missing" })).toMatchObject({ ok: false });
    expect((await application("draft")).messageDraft).toBeNull();
  });
});

describe("“Paste the form's questions” (hunt)", () => {
  it("drafts an answer to each from the profile, the facts and the saved answers, and saves nothing", async () => {
    await prisma().answer.createMany({ data: [{ question: "Notice period", answer: "One month", sort: 0 }, { question: "Right to work", answer: "", sort: 1 }] });
    await prisma().fact.create({ data: { applicationId: "sent", text: "I know their CTO from a meetup." } });
    const result = await answerFormQuestions({ id: "sent", questions: "  What is your notice period?  " });
    expect(result).toEqual({ ok: true, data: { answers: [{ question: "What is your notice period?", answer: "One month." }] } });

    const call = (ai.provider as MockProvider).calls[0];
    const sent = [call.system, ...call.messages.map((message) => message.content)].join("\n");
    expect(sent).toContain("<form>\nWhat is your notice period?\n</form>");
    expect(sent).toContain("- Notice period: One month");
    expect(sent).not.toContain("Right to work");
    expect(sent).toContain("- I know their CTO from a meetup.");
    expect(sent).toContain("We build ledgers.");
    expect(await prisma().chatMessage.count()).toBe(0);
    expect((await application()).messageDraft).toBeNull();
  });

  it("needs an AI provider, something pasted, and questions the model could find", async () => {
    expect(await answerFormQuestions({ id: "sent", questions: "   " })).toMatchObject({ ok: false });
    expect(await answerFormQuestions({ id: "sent", questions: "x".repeat(8001) })).toMatchObject({ ok: false });
    expect((ai.provider as MockProvider).calls).toHaveLength(0);
    expect(await answerFormQuestions({ id: "missing", questions: "Why?" })).toMatchObject({ ok: false });

    ai.provider = new MockProvider({ reply: () => ({ answers: [] }) });
    expect(await answerFormQuestions({ id: "sent", questions: "Terms and conditions" })).toMatchObject({ ok: false, error: expect.stringContaining("No questions were found") });

    ai.ready = false;
    expect(await answerFormQuestions({ id: "sent", questions: "Why?" })).toMatchObject({ ok: false, error: expect.stringContaining("needs an AI provider") });
  });
});
