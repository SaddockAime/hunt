import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

import { revalidatePath } from "next/cache";

import { createTestClient, resetDatabase } from "@/test/db";

import { suggestSent } from "./application-events";
import { answerSentSuggestion, setStatus, undoStatus } from "./status-actions";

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

const prisma = () => db.client!;

beforeEach(async () => {
  vi.mocked(revalidatePath).mockClear();
  await resetDatabase(prisma());
  await prisma().application.create({ data: { id: "app-1", company: "Ledgerly" } });
});
afterAll(() => prisma().$disconnect());

describe("setStatus and undoStatus (E2-5, DSH-6)", () => {
  it("moves an application with the status's toast, and refreshes every page", async () => {
    const result = await setStatus({ id: "app-1", to: "SENT" });
    expect(result).toMatchObject({ ok: true, toast: "Marked as sent. Fingers crossed!", data: { eventId: expect.any(String) } });
    expect(revalidatePath).toHaveBeenCalledWith("/", "layout");
    expect(await prisma().application.findUniqueOrThrow({ where: { id: "app-1" } })).toMatchObject({ status: "SENT", furthestStage: "SENT" });
  });

  it("records nothing when the status stays", async () => {
    expect(await setStatus({ id: "app-1", to: "DRAFT" })).toEqual({ ok: true, data: { eventId: null } });
    expect(await prisma().statusEvent.count()).toBe(0);
  });

  it("undoes a change, as long as nothing came after it", async () => {
    const sent = await setStatus({ id: "app-1", to: "SENT" });
    const eventId = sent.ok ? sent.data.eventId! : "";
    expect(await undoStatus({ eventId })).toMatchObject({ ok: true, toast: "Moved back to draft.", data: { status: "DRAFT" } });
    expect(await prisma().application.findUniqueOrThrow({ where: { id: "app-1" } })).toMatchObject({ status: "DRAFT", furthestStage: null, sentAt: null });
  });

  it("refuses to undo a change that was followed by another", async () => {
    const sent = await setStatus({ id: "app-1", to: "SENT" });
    await setStatus({ id: "app-1", to: "SCREENING" });
    expect(await undoStatus({ eventId: sent.ok ? sent.data.eventId! : "" })).toEqual({
      ok: false,
      error: "The status has changed again since, so this change can't be undone.",
    });
  });

  it("says so when the application is gone", async () => {
    expect(await setStatus({ id: "gone", to: "SENT" })).toEqual({ ok: false, error: "That application no longer exists." });
    expect(await undoStatus({ eventId: "gone" })).toEqual({ ok: false, error: "That application no longer exists." });
  });
});

describe("the record a send leaves, and an app's suggestion (hunt)", () => {
  const kinds = async () => (await prisma().applicationEvent.findMany({ where: { applicationId: "app-1" }, orderBy: [{ at: "asc" }, { kind: "asc" }] })).map((event) => event.kind);

  it("notes a send made past the scam warning", async () => {
    await setStatus({ id: "app-1", to: "SENT", sentVia: "EMAIL", acknowledgedScam: true });
    expect(await kinds()).toEqual(["APPROVED", "SAFETY_ACKNOWLEDGED", "SENT_CONFIRMED"]);
    expect(await prisma().application.findUniqueOrThrow({ where: { id: "app-1" } })).toMatchObject({ sentVia: "EMAIL" });
  });

  it("moves the application to what was suggested once the user says yes, as their own send", async () => {
    await suggestSent("app-1", "INTERVIEW", "");
    const result = await answerSentSuggestion({ id: "app-1", accept: true, sentVia: "PORTAL" });
    expect(result).toMatchObject({ ok: true, toast: expect.any(String), data: { eventId: expect.any(String) } });
    expect(revalidatePath).toHaveBeenCalledWith("/", "layout");
    expect(await prisma().application.findUniqueOrThrow({ where: { id: "app-1" } })).toMatchObject({ status: "INTERVIEW", sentVia: "PORTAL", sentAt: expect.any(Date) });
    expect(await kinds()).toEqual(["APPROVED", "SENT_CONFIRMED"]);

    // Undo takes it all back: a draft again, and nothing says it was sent.
    await undoStatus({ eventId: result.ok ? result.data.eventId! : "" });
    expect(await prisma().application.findUniqueOrThrow({ where: { id: "app-1" } })).toMatchObject({ status: "DRAFT", sentAt: null, sentVia: null });
    expect(await kinds()).toEqual([]);
  });

  it("changes nothing when the user says no", async () => {
    await suggestSent("app-1", "SENT", "");
    expect(await answerSentSuggestion({ id: "app-1", accept: false })).toEqual({ ok: true, toast: "Left as it was.", data: { eventId: null } });
    expect(await prisma().application.findUniqueOrThrow({ where: { id: "app-1" } })).toMatchObject({ status: "DRAFT", sentAt: null });
    expect(await kinds()).toEqual([]);
    expect(await prisma().statusEvent.count()).toBe(0);
  });

  it("does nothing without a suggestion waiting, even on a yes", async () => {
    expect(await answerSentSuggestion({ id: "app-1", accept: true })).toEqual({ ok: true, data: { eventId: null } });
    expect(await prisma().application.findUniqueOrThrow({ where: { id: "app-1" } })).toMatchObject({ status: "DRAFT" });
  });
});
