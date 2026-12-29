import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

import { createTestClient, resetDatabase } from "@/test/db";

import { eventDetail, loadRecord, recordEvent, recordLines } from "./application-events";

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
    expect(eventDetail("REPLY_LOGGED", "nonsense")).toEqual({ kind: "OTHER", text: "", summary: "" });
  });

  it("goes with its application", async () => {
    await recordEvent(prisma(), "app-1", "APPROVED");
    await prisma().application.delete({ where: { id: "app-1" } });
    expect(await prisma().applicationEvent.count()).toBe(0);
  });
});

describe("the record on the timeline (hunt)", () => {
  const row = (id: string, kind: Parameters<typeof recordEvent>[2], minute: number, detail: unknown = null) => ({ id, kind, at: t(minute), detail });

  it("says how it was sent, and leaves out an approval made by sending", () => {
    const lines = recordLines([row("a", "APPROVED", 1), row("b", "APPROVED", 5), row("c", "SENT_CONFIRMED", 5, { via: "EMAIL" }), row("d", "SAFETY_ACKNOWLEDGED", 5)]);
    expect(lines).toEqual([
      { id: "a", kind: "APPROVED", at: t(1) },
      { id: "c", kind: "SENT_CONFIRMED", at: t(5), via: "EMAIL" },
      { id: "d", kind: "SAFETY_ACKNOWLEDGED", at: t(5) },
    ]);
  });

  it("shows a logged reply with what it was, and a follow-up", () => {
    const record = [row("r", "REPLY_LOGGED", 1, { kind: "INTERVIEW", text: "Could we talk?", summary: "They want to talk." }), row("f", "FOLLOW_UP_SENT", 2)];
    expect(recordLines(record)).toEqual([
      { id: "r", kind: "REPLY_LOGGED", at: t(1), reply: "INTERVIEW", text: "Could we talk?", summary: "They want to talk." },
      { id: "f", kind: "FOLLOW_UP_SENT", at: t(2) },
    ]);
  });
});
