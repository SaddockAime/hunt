import { describe, expect, it } from "vitest";

import { getStarted, type GetStartedState } from "./get-started";

const none: GetStartedState = { profile: false, ai: false, letter: false, jobs: false, agent: false, backup: false };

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
    ]);
    expect(items.find((item) => item.id === "jobs")!.href).toBe("/settings?section=jobs");
    expect(done).toBe(0);
    expect(finished).toBe(false);
  });

  it("ticks what's done, and is finished once every needed step is, optional ones or not", () => {
    const needed = { ...none, profile: true, letter: true, jobs: true, agent: true, backup: true };
    expect(getStarted({ ...needed, backup: false }).finished).toBe(false);
    const list = getStarted(needed);
    expect(list.finished).toBe(true);
    expect(list.done).toBe(5);
    expect(list.items.filter((item) => !item.done).map((item) => item.id)).toEqual(["ai"]);
  });

  it("leaves the job sources, which are the whole copy's, to whoever runs it", () => {
    expect(getStarted(none, { admin: false }).items.map((item) => item.id)).toEqual(["profile", "letter", "agent", "backup", "ai"]);
    expect(getStarted({ ...none, profile: true, letter: true, agent: true, backup: true }, { admin: false }).finished).toBe(true);
  });

  it("doesn't need the letter template once an AI provider writes the letters", () => {
    const withAi = getStarted({ ...none, ai: true, profile: true, jobs: true, agent: true, backup: true });
    expect(withAi.items.find((item) => item.id === "letter")).toMatchObject({ optional: true, done: false });
    expect(withAi.finished).toBe(true);
    expect(getStarted({ ...none, profile: true, jobs: true, agent: true, backup: true }).finished).toBe(false);
  });

  it("sends each step to a page that has it: the letter template to Documents, the export to Data and backups", () => {
    const hrefs = Object.fromEntries(getStarted(none).items.map((item) => [item.id, item.href]));
    expect(hrefs).toMatchObject({ letter: "/settings?section=documents", backup: "/settings?section=data" });
    expect(getStarted(none).items.find((item) => item.id === "backup")!.title).toBe("Download an export");
  });
});
