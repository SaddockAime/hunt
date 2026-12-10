import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

import { MockProvider } from "@/lib/ai/providers/mock";
import { createTestClient, resetDatabase } from "@/test/db";

import { logFollowUp, logReply, readPastedReply, removeLogged } from "./journey-actions";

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

const prisma = () => db.client!;
const sentAt = new Date("2026-11-02T09:00:00Z");
const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Kigali", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
const application = () => prisma().application.findUniqueOrThrow({ where: { id: "app-1" } });
const record = () => prisma().applicationEvent.findMany({ where: { applicationId: "app-1" }, orderBy: { at: "asc" } });

beforeEach(async () => {
  await resetDatabase(prisma());
  ai.ready = true;
  ai.provider = new MockProvider({ reply: () => ({ kind: "INTERVIEW", summary: "Invites you to a call on Thursday.", questions: [], confirmedTime: null, unrelated: false }) });
  await prisma().application.create({ data: { id: "app-1", company: "Ledgerly", role: "Designer", status: "SENT", furthestStage: "SENT", sentAt } });
  await prisma().application.create({ data: { id: "draft", company: "Draft Co" } });
});
afterAll(() => prisma().$disconnect());

describe("“They replied” (hunt)", () => {
  it("keeps the reply with its day and text, restarts “Quiet for”, and offers the status it leads to", async () => {
    const result = await logReply({ id: "app-1", kind: "INTERVIEW", on: "2026-11-10", text: "  Can you do Thursday at 10?  ", summary: "" });
    expect(result).toEqual({ ok: true, toast: "Reply logged.", data: { suggest: "INTERVIEW" } });
    const at = new Date("2026-11-10T12:00:00Z");
    expect(await record()).toMatchObject([{ kind: "REPLY_LOGGED", at, detail: { kind: "INTERVIEW", text: "Can you do Thursday at 10?", summary: "" } }]);
    // The status is the user's to change: logging only offers it.
    expect(await application()).toMatchObject({ status: "SENT", contactedAt: at });
  });

  it("logs today's reply as of now, and never moves the latest contact back", async () => {
    const before = Date.now();
    await logReply({ id: "app-1", kind: "ACKNOWLEDGEMENT", on: today() });
    const [first] = await record();
    expect(first.at.getTime()).toBeGreaterThanOrEqual(before);
    const latest = (await application()).contactedAt;

    // An older reply logged afterwards is on the record, but isn't the latest contact.
    expect(await logReply({ id: "app-1", kind: "QUESTION", on: "2026-11-03" })).toMatchObject({ ok: true, data: { suggest: "SCREENING" } });
    expect((await application()).contactedAt).toEqual(latest);
    expect(await record()).toHaveLength(2);
  });

  it("offers no status for a reply that changes nothing, or one behind where it is", async () => {
    expect(await logReply({ id: "app-1", kind: "ACKNOWLEDGEMENT", on: "2026-11-03" })).toMatchObject({ ok: true, data: { suggest: null } });
    expect(await logReply({ id: "app-1", kind: "REJECTION", on: "2026-11-04" })).toMatchObject({ ok: true, data: { suggest: "REJECTED" } });
    await prisma().application.update({ where: { id: "app-1" }, data: { status: "OFFER", furthestStage: "OFFER" } });
    expect(await logReply({ id: "app-1", kind: "INTERVIEW", on: "2026-11-05" })).toMatchObject({ ok: true, data: { suggest: null } });
  });

  it("refuses a day still to come, a draft, and an application that's gone", async () => {
    expect(await logReply({ id: "app-1", kind: "OTHER", on: "2999-01-01" })).toEqual({ ok: false, error: "That day hasn't come yet. Choose the day the reply came." });
    expect(await logReply({ id: "draft", kind: "OTHER", on: "2026-11-03" })).toEqual({ ok: false, error: "Mark it as sent first: this is for an application that went out." });
    expect(await logReply({ id: "gone", kind: "OTHER", on: "2026-11-03" })).toEqual({ ok: false, error: "That application no longer exists." });
    expect(await logReply({ id: "app-1", kind: "OTHER", on: "last week" })).toMatchObject({ ok: false });
    expect(await prisma().applicationEvent.count()).toBe(0);
  });

  it("has the AI say what a pasted reply is, without saving anything", async () => {
    const text = "Hi Jane, thanks for applying. Could we talk on Thursday at 10?";
    expect(await readPastedReply({ id: "app-1", text })).toEqual({ ok: true, data: { kind: "INTERVIEW", summary: "Invites you to a call on Thursday." } });
    const prompt = JSON.stringify((ai.provider as MockProvider).calls.at(-1));
    expect(prompt).toContain("Could we talk on Thursday at 10?");
    expect(prompt).toContain("Designer at Ledgerly");
    expect(await prisma().applicationEvent.count()).toBe(0);

    ai.ready = false;
    expect(await readPastedReply({ id: "app-1", text })).toMatchObject({ ok: false, error: expect.stringContaining("needs an AI provider") });
    expect(await readPastedReply({ id: "app-1", text: "Too short" })).toMatchObject({ ok: false });
  });
});

describe("“I followed up” (hunt)", () => {
  it("goes on the record and restarts “Quiet for”, without AI", async () => {
    ai.ready = false;
    const before = Date.now();
    expect(await logFollowUp({ id: "app-1" })).toEqual({ ok: true, toast: "Noted. “Quiet for” starts again from today.", data: null });
    const [event] = await record();
    expect(event).toMatchObject({ kind: "FOLLOW_UP_SENT" });
    expect(event.at.getTime()).toBeGreaterThanOrEqual(before);
    expect((await application()).contactedAt).toEqual(event.at);
    expect(await logFollowUp({ id: "draft" })).toMatchObject({ ok: false });
    expect(await logFollowUp({ id: "gone" })).toEqual({ ok: false, error: "That application no longer exists." });
  });
});

describe("taking a logged line out again (hunt)", () => {
  it("removes it, and puts the latest contact back to the one before", async () => {
    await logReply({ id: "app-1", kind: "QUESTION", on: "2026-11-05" });
    await logReply({ id: "app-1", kind: "INTERVIEW", on: "2026-11-10" });
    const [first, second] = await record();

    expect(await removeLogged({ id: "app-1", eventId: second.id })).toEqual({ ok: true, toast: "Removed.", data: null });
    expect((await application()).contactedAt).toEqual(first.at);
    expect(await removeLogged({ id: "app-1", eventId: first.id })).toMatchObject({ ok: true });
    expect((await application()).contactedAt).toBeNull();
    expect(await removeLogged({ id: "app-1", eventId: first.id })).toEqual({ ok: false, error: "That line is already gone." });
  });

  it("leaves a later contact alone, and never removes what the user approved or sent", async () => {
    await logReply({ id: "app-1", kind: "QUESTION", on: "2026-11-05" });
    const later = new Date("2026-11-20T10:00:00Z");
    await prisma().application.update({ where: { id: "app-1" }, data: { contactedAt: later } });
    const [reply] = await record();
    await removeLogged({ id: "app-1", eventId: reply.id });
    expect((await application()).contactedAt).toEqual(later);

    const sent = await prisma().applicationEvent.create({ data: { applicationId: "app-1", kind: "SENT_CONFIRMED" } });
    expect(await removeLogged({ id: "app-1", eventId: sent.id })).toMatchObject({ ok: false });
    // Nor a line of another application.
    const other = await prisma().applicationEvent.create({ data: { applicationId: "draft", kind: "FOLLOW_UP_SENT" } });
    expect(await removeLogged({ id: "app-1", eventId: other.id })).toMatchObject({ ok: false });
    expect(await prisma().applicationEvent.count()).toBe(2);
  });
});
