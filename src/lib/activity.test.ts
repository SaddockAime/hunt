import { describe, expect, it } from "vitest";

import { activityTimeline, recordText } from "./activity";

const at = (day: number, hour = 10) => new Date(2026, 9, day, hour);

describe("activityTimeline (E8-9)", () => {
  it("merges notes and status changes, newest first, with the creation last", () => {
    const timeline = activityTimeline({
      notes: [
        { id: "n1", body: "Called John.", createdAt: at(3, 15), updatedAt: at(3, 15) },
        { id: "n2", body: "Sent a thank-you.", createdAt: at(1), updatedAt: at(2) },
      ],
      events: [
        { id: "e1", to: "SENT", at: at(1, 9) },
        { id: "e2", to: "INTERVIEW", at: at(3, 9) },
      ],
      createdAt: at(1, 9),
      now: at(5),
    });
    expect(timeline).toEqual([
      { kind: "note", id: "n1", body: "Called John.", date: "3 Oct", edited: false },
      { kind: "status", id: "e2", status: "INTERVIEW", date: "3 Oct" },
      { kind: "note", id: "n2", body: "Sent a thank-you.", date: "1 Oct", edited: true },
      { kind: "status", id: "e1", status: "SENT", date: "1 Oct" },
      { kind: "created", id: "created", date: "1 Oct" },
    ]);
  });

  it("adds the year to dates from another year", () => {
    const [created] = activityTimeline({ notes: [], events: [], createdAt: new Date(2025, 11, 30), now: at(5) });
    expect(created).toEqual({ kind: "created", id: "created", date: "30 Dec 2025" });
  });

  it("puts the record among them: what the user approved and sent, and what an app only said (hunt)", () => {
    const timeline = activityTimeline({
      notes: [],
      events: [{ id: "e1", to: "SENT", at: at(4, 9) }],
      record: [
        { id: "r1", kind: "APPROVED", at: at(2) },
        { id: "r2", kind: "SENT_CONFIRMED", at: at(4, 9), via: "PORTAL" },
      ],
      createdAt: at(1, 9),
      now: at(5),
    });
    expect(timeline).toEqual([
      { kind: "status", id: "e1", status: "SENT", date: "4 Oct" },
      { kind: "record", id: "r2", text: "You said you sent it on their site or a job portal. hunt sent nothing", date: "4 Oct" },
      { kind: "record", id: "r1", text: "You approved it", date: "2 Oct" },
      { kind: "created", id: "created", date: "1 Oct" },
    ]);
  });

  it("never says hunt sent an application: Gmail goes out on the user's click", () => {
    const line = (via: "GMAIL" | "EMAIL" | "OTHER" | null) => recordText({ id: "r", kind: "SENT_CONFIRMED", at: at(1), via });
    expect(line("GMAIL")).toBe("You sent it with Gmail from hunt, on your own click");
    expect(line("EMAIL")).toBe("You said you sent it by email. hunt sent nothing");
    expect(line("OTHER")).toBe("You said you sent it another way. hunt sent nothing");
    expect(line(null)).toBe("You said you sent it. hunt sent nothing");
    expect(recordText({ id: "r", kind: "SENT_SUGGESTED", at: at(1) })).toBe("An app connected to hunt said you sent it. Waiting for your answer");
    expect(recordText({ id: "r", kind: "SAFETY_ACKNOWLEDGED", at: at(1) })).toBe("You marked it as sent after the scam warning");
  });

  it("has the whole journey: mail either way, logged replies and follow-ups, interviews and the offer (hunt)", () => {
    const timeline = activityTimeline({
      notes: [],
      events: [],
      record: [
        { id: "r1", kind: "REPLY_LOGGED", at: at(3), reply: "INTERVIEW", text: "Can you do Thursday at 10?", summary: "" },
        { id: "r2", kind: "FOLLOW_UP_SENT", at: at(2) },
      ],
      emails: [
        { id: "m1", incoming: true, who: "Dana at Ledgerly", subject: "Your application", sentAt: at(2, 8) },
        { id: "m2", incoming: false, who: "", subject: "Re: Your application", sentAt: at(2, 9) },
      ],
      interviews: [
        { id: "i1", round: 1, at: at(4) },
        { id: "i2", round: 2, at: at(9) },
      ],
      offer: { at: at(4, 15), salary: " €82,000 a year " },
      createdAt: at(1, 9),
      now: at(5),
    });
    expect(timeline).toEqual([
      { kind: "record", id: "interview:i2", text: "Interview, round 2", date: "9 Oct", upcoming: true },
      { kind: "record", id: "offer", text: "Offer written down: €82,000 a year", date: "4 Oct" },
      { kind: "record", id: "interview:i1", text: "Interview", date: "4 Oct" },
      { kind: "record", id: "r1", text: "They replied: an interview invitation", date: "3 Oct", body: "Can you do Thursday at 10?", removable: "r1" },
      { kind: "record", id: "r2", text: "You followed up", date: "2 Oct", removable: "r2" },
      { kind: "email", id: "m2", incoming: false, who: "", subject: "Re: Your application", date: "2 Oct" },
      { kind: "email", id: "m1", incoming: true, who: "Dana at Ledgerly", subject: "Your application", date: "2 Oct" },
      { kind: "created", id: "created", date: "1 Oct" },
    ]);
  });

  it("shows the AI's line on a logged reply rather than its text, and cuts a long one", () => {
    const body = (text: string, summary = "") =>
      activityTimeline({ notes: [], events: [], record: [{ id: "r", kind: "REPLY_LOGGED", at: at(2), reply: "OTHER", text, summary }], createdAt: at(1), now: at(5) })[0];
    expect(body("Long words.", "Asks about your notice period.")).toMatchObject({ text: "They replied", body: "Asks about your notice period." });
    expect(body("")).not.toHaveProperty("body");
    const long = body("word ".repeat(200));
    expect(long).toMatchObject({ body: expect.stringMatching(/…$/) });
    expect((long as { body: string }).body.length).toBeLessThanOrEqual(400);
    expect(activityTimeline({ notes: [], events: [], offer: { at: at(2), salary: "" }, createdAt: at(1), now: at(5) })[0]).toMatchObject({ text: "Offer written down" });
  });
});
