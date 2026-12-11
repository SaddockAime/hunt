import { describe, expect, it } from "vitest";

import { getStarted, type GetStartedState } from "./get-started";

const none: GetStartedState = { profile: false, ai: false, letter: false, jobs: false, agent: false, mail: false, notifications: false, backup: false };

describe("getStarted (hunt)", () => {
  it("lists the needed steps first, then the optional ones, each linked to its place", () => {
    const { items, done, finished } = getStarted(none);
    expect(items.map((item) => [item.id, item.optional])).toEqual([
      ["profile", false],
      ["letter", false],
      ["jobs", false],
      ["agent", false],
      ["backup", false],
      ["ai", true],
      ["mail", true],
      ["notifications", true],
    ]);
    expect(items.find((item) => item.id === "jobs")!.href).toBe("/settings?section=jobs");
    expect(done).toBe(0);
    expect(finished).toBe(false);
  });

  it("ticks what's done, and is finished once every needed step is, optional ones or not", () => {
    const needed = { ...none, profile: true, letter: true, jobs: true, agent: true, backup: true };
    expect(getStarted({ ...needed, backup: false }).finished).toBe(false);
    const list = getStarted({ ...needed, mail: true });
    expect(list.finished).toBe(true);
    expect(list.done).toBe(6);
    expect(list.items.filter((item) => !item.done).map((item) => item.id)).toEqual(["ai", "notifications"]);
  });
});
