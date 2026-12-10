import { describe, expect, it } from "vitest";

import { journey } from "./journey";

const at = (day: number, hour = 10) => new Date(2026, 9, day, hour);
const now = at(20);

describe("an application's journey (hunt)", () => {
  it("starts as a draft, with nothing else reached", () => {
    const { steps, ended } = journey({ status: "DRAFT", furthestStage: null, sentAt: null, createdAt: at(1), events: [] }, now);
    expect(steps).toEqual([
      { key: "DRAFT", label: "Draft", reached: true, current: true, date: "1 Oct" },
      { key: "SENT", label: "Sent", reached: false, current: false, date: null },
      { key: "SCREENING", label: "Screening", reached: false, current: false, date: null },
      { key: "INTERVIEW", label: "Interview", reached: false, current: false, date: null },
      { key: "OFFER", label: "Offer", reached: false, current: false, date: null },
    ]);
    expect(ended).toBeNull();
  });

  it("dates each stage by the first time it got there, whatever order the history comes in", () => {
    const { steps } = journey(
      {
        status: "INTERVIEW",
        furthestStage: "INTERVIEW",
        sentAt: at(3),
        createdAt: at(1),
        events: [
          { to: "INTERVIEW", at: at(12) },
          { to: "SENT", at: at(3) },
          { to: "SCREENING", at: at(7) },
          // Back and forth: the first time counts.
          { to: "SCREENING", at: at(9) },
        ],
      },
      now,
    );
    expect(steps.map((step) => [step.key, step.reached, step.current, step.date])).toEqual([
      ["DRAFT", true, false, "1 Oct"],
      ["SENT", true, false, "3 Oct"],
      ["SCREENING", true, false, "7 Oct"],
      ["INTERVIEW", true, true, "12 Oct"],
      ["OFFER", false, false, null],
    ]);
  });

  it("marks a stage it jumped over as reached, without a date", () => {
    const { steps } = journey({ status: "INTERVIEW", furthestStage: "INTERVIEW", sentAt: at(5), createdAt: at(1), events: [{ to: "INTERVIEW", at: at(5) }] }, now);
    expect(steps.map((step) => [step.key, step.reached, step.date])).toEqual([
      ["DRAFT", true, "1 Oct"],
      ["SENT", true, "5 Oct"],
      ["SCREENING", true, null],
      ["INTERVIEW", true, "5 Oct"],
      ["OFFER", false, null],
    ]);
  });

  it("says how it ended, and keeps how far it got", () => {
    const rejected = journey(
      { status: "REJECTED", furthestStage: "SCREENING", sentAt: at(3), createdAt: at(1), events: [{ to: "SENT", at: at(3) }, { to: "SCREENING", at: at(6) }, { to: "REJECTED", at: at(10) }] },
      now,
    );
    expect(rejected.ended).toEqual({ status: "REJECTED", label: "Rejected", date: "10 Oct" });
    expect(rejected.steps.filter((step) => step.reached).map((step) => step.key)).toEqual(["DRAFT", "SENT", "SCREENING"]);
    expect(rejected.steps.some((step) => step.current)).toBe(false);

    // A draft the user decided against never went out.
    const declined = journey({ status: "DECLINED", furthestStage: null, sentAt: null, createdAt: at(1), events: [{ to: "DECLINED", at: at(2) }] }, now);
    expect(declined.ended).toEqual({ status: "DECLINED", label: "Declined", date: "2 Oct" });
    expect(declined.steps.filter((step) => step.reached).map((step) => step.key)).toEqual(["DRAFT"]);
  });
});
