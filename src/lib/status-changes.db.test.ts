import { afterAll, beforeEach, describe, expect, it } from "vitest";

import { createTestClient, resetDatabase } from "@/test/db";

import { applyStatusChange, undoStatusChange } from "./status-changes";

const db = createTestClient();

beforeEach(() => resetDatabase(db));
afterAll(() => db.$disconnect());

const t = (minute: number) => new Date(Date.UTC(2026, 8, 27, 12, minute));

async function fields(id: string) {
  return db.application.findUniqueOrThrow({
    where: { id },
    select: { status: true, furthestStage: true, sentAt: true },
  });
}

describe("applyStatusChange", () => {
  it("updates the application and records the event in one go", async () => {
    const { id } = await db.application.create({ data: { company: "Ledgerly" } });
    const result = await applyStatusChange(db, id, "SENT", t(0));

    expect(result).toMatchObject({
      outcome: "changed",
      event: { applicationId: id, from: "DRAFT", to: "SENT", at: t(0), previousFurthestStage: null, previousSentAt: null },
    });
    expect(await fields(id)).toEqual({ status: "SENT", furthestStage: "SENT", sentAt: t(0) });
  });

  it("records nothing when the status doesn't change", async () => {
    const { id } = await db.application.create({ data: {} });
    expect(await applyStatusChange(db, id, "DRAFT", t(0))).toEqual({ outcome: "unchanged" });
    expect(await db.statusEvent.count()).toBe(0);
  });

  it("reports a missing application", async () => {
    expect(await applyStatusChange(db, "missing", "SENT", t(0))).toEqual({ outcome: "not-found" });
  });

  it("applies concurrent changes one after the other", async () => {
    const { id } = await db.application.create({ data: {} });
    await Promise.all([
      applyStatusChange(db, id, "SENT", t(0)),
      applyStatusChange(db, id, "SCREENING", t(1)),
    ]);
    const events = await db.statusEvent.findMany({ orderBy: { at: "asc" } });
    // Whichever ran second saw the first one's result.
    expect(events).toHaveLength(2);
    expect(events[1].from).toBe(events[0].to);
    expect((await fields(id)).furthestStage).toBe("SCREENING");
  });
});

describe("a card's place on the board (public issue 60)", () => {
  const place = async (id: string) => (await db.application.findUniqueOrThrow({ where: { id } })).boardSort;

  it("gives it up on a status change, so the card goes on top of its new column", async () => {
    const { id } = await db.application.create({ data: { boardSort: 3 } });
    expect(await applyStatusChange(db, id, "SENT", t(0))).toMatchObject({ event: { previousBoardSort: 3 } });
    expect(await place(id)).toBeNull();
  });

  it("gets it back on Undo", async () => {
    const { id } = await db.application.create({ data: { boardSort: 3 } });
    const change = await applyStatusChange(db, id, "SENT", t(0));
    if (change.outcome !== "changed") throw new Error("expected a change");
    await undoStatusChange(db, change.event.id);
    expect(await place(id)).toBe(3);
  });
});

describe("undoStatusChange", () => {
  it("restores the previous status, stage and sent date, and deletes the event", async () => {
    const { id } = await db.application.create({ data: {} });
    await applyStatusChange(db, id, "SCREENING", t(0));
    const accidental = await applyStatusChange(db, id, "OFFER", t(1));
    if (accidental.outcome !== "changed") throw new Error("expected a change");

    expect(await undoStatusChange(db, accidental.event.id)).toEqual({ outcome: "undone", status: "SCREENING" });
    expect(await fields(id)).toEqual({ status: "SCREENING", furthestStage: "SCREENING", sentAt: t(0) });
    expect(await db.statusEvent.count()).toBe(1);
  });

  it("undoes a first move out of Draft completely", async () => {
    const { id } = await db.application.create({ data: {} });
    const sent = await applyStatusChange(db, id, "SENT", t(0));
    if (sent.outcome !== "changed") throw new Error("expected a change");

    await undoStatusChange(db, sent.event.id);
    expect(await fields(id)).toEqual({ status: "DRAFT", furthestStage: null, sentAt: null });
  });

  it("only undoes the latest change", async () => {
    const { id } = await db.application.create({ data: {} });
    const first = await applyStatusChange(db, id, "SENT", t(0));
    await applyStatusChange(db, id, "INTERVIEW", t(1));
    if (first.outcome !== "changed") throw new Error("expected a change");

    expect(await undoStatusChange(db, first.event.id)).toEqual({ outcome: "superseded" });
    expect((await fields(id)).status).toBe("INTERVIEW");
    expect(await undoStatusChange(db, "missing")).toEqual({ outcome: "not-found" });
  });
});

describe("how it was sent (E29-7)", () => {
  const via = async (id: string) => (await db.application.findUniqueOrThrow({ where: { id }, select: { sentVia: true } })).sentVia;

  it("keeps it on the first send only, and forgets it when that send is undone", async () => {
    const { id } = await db.application.create({ data: { company: "Ledgerly" } });
    const sent = await applyStatusChange(db, id, "SENT", t(0), { sentVia: "GMAIL" });
    expect(await via(id)).toBe("GMAIL");

    // Moving on later doesn't change how it went out.
    await applyStatusChange(db, id, "SCREENING", t(1), { sentVia: "EMAIL" });
    expect(await via(id)).toBe("GMAIL");

    await undoStatusChange(db, (await db.statusEvent.findFirstOrThrow({ where: { to: "SCREENING" } })).id);
    expect(await via(id)).toBe("GMAIL");
    if (sent.outcome !== "changed") throw new Error("not sent");
    await undoStatusChange(db, sent.event.id);
    expect(await via(id)).toBeNull();
  });

  it("stays unsaid when it isn't given", async () => {
    const { id } = await db.application.create({ data: {} });
    await applyStatusChange(db, id, "SENT", t(0));
    expect(await via(id)).toBeNull();
  });
});

describe("the application's record of a send (hunt)", () => {
  const record = async (id: string) => (await db.applicationEvent.findMany({ where: { applicationId: id }, orderBy: [{ at: "asc" }, { kind: "asc" }] })).map((event) => [event.kind, event.detail]);

  it("writes the user's approval and their send, with how, on the first send only", async () => {
    const { id } = await db.application.create({ data: { company: "Ledgerly" } });
    await applyStatusChange(db, id, "SENT", t(0), { sentVia: "PORTAL" });
    expect(await record(id)).toEqual([
      ["APPROVED", null],
      ["SENT_CONFIRMED", { via: "PORTAL" }],
    ]);
    // Moving on afterwards is no second send.
    await applyStatusChange(db, id, "INTERVIEW", t(1));
    expect(await db.applicationEvent.count()).toBe(2);
  });

  it("keeps an earlier approval, notes a send past the scam warning, and answers what an app suggested", async () => {
    const { id } = await db.application.create({ data: { company: "Ledgerly" } });
    await db.applicationEvent.createMany({
      data: [
        { applicationId: id, kind: "APPROVED", at: t(0) },
        { applicationId: id, kind: "SENT_SUGGESTED", at: t(1), detail: { status: "SENT", by: "" } },
      ],
    });
    await applyStatusChange(db, id, "SENT", t(2), { acknowledgedScam: true });
    const events = await db.applicationEvent.findMany({ where: { applicationId: id }, orderBy: [{ at: "asc" }, { kind: "asc" }] });
    expect(events.map((event) => [event.kind, event.at])).toEqual([
      ["APPROVED", t(0)],
      ["SAFETY_ACKNOWLEDGED", t(2)],
      ["SENT_CONFIRMED", t(2)],
    ]);
    expect(events[2].detail).toEqual({ via: null });
  });

  it("records a first send that jumps straight to a later status", async () => {
    const { id } = await db.application.create({ data: {} });
    await applyStatusChange(db, id, "INTERVIEW", t(0));
    expect((await record(id)).map(([kind]) => kind)).toEqual(["APPROVED", "SENT_CONFIRMED"]);
    // Declining a draft says nothing about sending.
    const other = await db.application.create({ data: {} });
    await applyStatusChange(db, other.id, "DECLINED", t(0));
    expect(await record(other.id)).toEqual([]);
  });

  it("takes the send out of the record when it's undone, and the approval only if that send was it", async () => {
    const own = await db.application.create({ data: {} });
    const sent = await applyStatusChange(db, own.id, "SENT", t(0), { sentVia: "EMAIL", acknowledgedScam: true });
    if (sent.outcome !== "changed") throw new Error("not sent");
    await undoStatusChange(db, sent.event.id);
    expect(await record(own.id)).toEqual([]);

    const agent = await db.application.create({ data: {} });
    await db.applicationEvent.create({ data: { applicationId: agent.id, kind: "APPROVED", at: t(0) } });
    const again = await applyStatusChange(db, agent.id, "SENT", t(3));
    if (again.outcome !== "changed") throw new Error("not sent");
    await undoStatusChange(db, again.event.id);
    expect(await record(agent.id)).toEqual([["APPROVED", null]]);
  });

  it("leaves the record alone when a later change is undone", async () => {
    const { id } = await db.application.create({ data: {} });
    await applyStatusChange(db, id, "SENT", t(0));
    const moved = await applyStatusChange(db, id, "SCREENING", t(1));
    if (moved.outcome !== "changed") throw new Error("not moved");
    await undoStatusChange(db, moved.event.id);
    expect((await record(id)).map(([kind]) => kind)).toEqual(["APPROVED", "SENT_CONFIRMED"]);
  });
});
