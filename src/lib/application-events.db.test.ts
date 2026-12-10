import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

import { createTestClient, resetDatabase } from "@/test/db";

import { dismissSuggestions, eventDetail, loadRecord, pendingSuggestion, pendingSuggestions, recordEvent, recordLines, suggestSent } from "./application-events";

const db = vi.hoisted(() => ({ client: undefined as ReturnType<typeof createTestClient> | undefined }));
vi.mock("@/lib/prisma", async () => {
  const { createTestClient } = await import("@/test/db");
  db.client = createTestClient();
  return { prisma: db.client };
});

const prisma = () => db.client!;
const t = (minute: number) => new Date(Date.UTC(2026, 11, 10, 12, minute));

beforeEach(async () => {
  await resetDatabase(prisma());
  await prisma().application.create({ data: { id: "app-1", company: "Ledgerly" } });
});
afterAll(() => prisma().$disconnect());

describe("an application's record (hunt)", () => {
  it("keeps each event with its date and detail, oldest first", async () => {
    await recordEvent(prisma(), "app-1", "SENT_CONFIRMED", { via: "PORTAL" }, t(5));
    await recordEvent(prisma(), "app-1", "APPROVED", null, t(1));
    // A kind from a newer version is left out rather than breaking the page.
    await prisma().applicationEvent.create({ data: { applicationId: "app-1", kind: "FROM_THE_FUTURE", at: t(9) } });

    const record = await loadRecord("app-1");
    expect(record.map((row) => [row.kind, row.at])).toEqual([
      ["APPROVED", t(1)],
      ["SENT_CONFIRMED", t(5)],
    ]);
    expect(eventDetail("SENT_CONFIRMED", record[1].detail)).toEqual({ via: "PORTAL" });
  });

  it("reads a detail it doesn't understand as the kind's empty one", () => {
    expect(eventDetail("SENT_CONFIRMED", { via: "PIGEON" })).toEqual({ via: null });
    expect(eventDetail("SENT_CONFIRMED", null)).toEqual({ via: null });
    expect(eventDetail("SENT_SUGGESTED", "nonsense")).toEqual({ status: "SENT", by: "" });
  });

  it("goes with its application", async () => {
    await recordEvent(prisma(), "app-1", "APPROVED");
    await prisma().application.delete({ where: { id: "app-1" } });
    expect(await prisma().applicationEvent.count()).toBe(0);
  });
});

describe("what an app says was sent (hunt)", () => {
  it("waits as one suggestion per application, the latest replacing the one before", async () => {
    await suggestSent("app-1", "SENT", "Claude", t(1));
    await suggestSent("app-1", "INTERVIEW", "x".repeat(200), t(2));

    expect(await prisma().applicationEvent.count()).toBe(1);
    const waiting = await pendingSuggestion("app-1");
    expect(waiting).toMatchObject({ applicationId: "app-1", status: "INTERVIEW", at: t(2) });
    expect(waiting?.by).toHaveLength(80);
    // Nothing about the application changed.
    expect(await prisma().application.findUniqueOrThrow({ where: { id: "app-1" } })).toMatchObject({ status: "DRAFT", sentAt: null });
  });

  it("lists every application with one waiting, newest first, but not sent or archived ones", async () => {
    await prisma().application.createMany({
      data: [
        { id: "app-2", company: "Kestrel" },
        { id: "sent", company: "Sent", status: "SENT", sentAt: t(0) },
        { id: "archived", company: "Archived", archivedAt: t(0) },
      ],
    });
    await suggestSent("app-1", "SENT", "", t(1));
    await suggestSent("app-2", "SENT", "", t(3));
    await suggestSent("sent", "INTERVIEW", "", t(4));
    await suggestSent("archived", "SENT", "", t(5));

    expect((await pendingSuggestions()).map((suggestion) => suggestion.applicationId)).toEqual(["app-2", "app-1"]);
    expect(await pendingSuggestion("sent")).toBeNull();
    expect(await pendingSuggestion("archived")).toBeNull();
  });

  it("is gone once turned down", async () => {
    await suggestSent("app-1", "SENT", "");
    await recordEvent(prisma(), "app-1", "APPROVED");
    await dismissSuggestions("app-1");
    expect(await pendingSuggestion("app-1")).toBeNull();
    expect((await loadRecord("app-1")).map((row) => row.kind)).toEqual(["APPROVED"]);
  });
});

describe("the record on the timeline (hunt)", () => {
  const row = (id: string, kind: Parameters<typeof recordEvent>[2], minute: number, detail: unknown = null) => ({ id, kind, at: t(minute), detail });

  it("says how it was sent, and leaves out an approval made by sending", () => {
    const lines = recordLines([row("a", "APPROVED", 1), row("b", "APPROVED", 5), row("c", "SENT_CONFIRMED", 5, { via: "EMAIL" }), row("d", "SAFETY_ACKNOWLEDGED", 5)], { sent: true });
    expect(lines).toEqual([
      { id: "a", kind: "APPROVED", at: t(1) },
      { id: "c", kind: "SENT_CONFIRMED", at: t(5), via: "EMAIL" },
      { id: "d", kind: "SAFETY_ACKNOWLEDGED", at: t(5) },
    ]);
  });

  it("shows a suggestion only while the application was never sent", () => {
    const record = [row("s", "SENT_SUGGESTED", 1, { status: "SENT", by: "" })];
    expect(recordLines(record, { sent: false })).toEqual([{ id: "s", kind: "SENT_SUGGESTED", at: t(1) }]);
    expect(recordLines(record, { sent: true })).toEqual([]);
  });
});
