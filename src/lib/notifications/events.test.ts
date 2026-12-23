import { describe, expect, it } from "vitest";

import { EVENT_NAMES, EVENTS, eventOn } from "./events";

describe("the events (E26-1)", () => {
  it("are on by default only for agent runs, withdrawn portals, autopilot (hunt) and documents written", () => {
    expect(EVENT_NAMES.filter((name) => EVENTS[name].on)).toEqual(["agent.run.finished", "portal.withdrawn", "autopilot.sent", "autopilot.needs-you", "documents.written"]);
    expect(eventOn({}, "draft.ready")).toBe(false);
    expect(eventOn({ "draft.ready": true, "agent.run.finished": false }, "agent.run.finished")).toBe(false);
  });

  it("build an agent run's message: what's new for each search with its best posting, then the failed portals", () => {
    const data = {
      newCount: 15,
      searches: [
        { name: "Backend, Berlin", newCount: 9, best: { title: "Backend Engineer", company: "Zalando", coverage: { hit: 5, total: 6 }, profile: "Backend" } },
        { name: "Remote frontend", newCount: 6, best: { title: "Frontend Developer", company: "Doist", coverage: null, profile: "Frontend" } },
      ],
      failed: [
        { portal: "JSearch", why: "out of searches" },
        { portal: "Jobicy", why: "no answer" },
      ],
      postings: [],
      path: "/jobs?found=agent",
    };
    expect(EVENTS["agent.run.finished"].message(data)).toEqual({
      title: "Agent run finished · 15 new postings",
      text: [
        "Backend, Berlin: 9 new · best Backend Engineer at Zalando, covers 5 of 6 (Backend)",
        "Remote frontend: 6 new · best Frontend Developer at Doist (Frontend)",
        "2 portals failed: JSearch (out of searches), Jobicy (no answer)",
      ].join("\n"),
      path: "/jobs?found=agent",
    });
    expect(EVENTS["agent.run.finished"].hasNews!({ ...data, newCount: 0, failed: [] })).toBe(false);
  });

  it("say what stopped a run, when it couldn't finish or couldn't score, as something to report", () => {
    const stopped = { newCount: 0, searches: [], failed: [], postings: [], path: "/agent", problem: "The AI provider says this account is out of credit." };
    expect(EVENTS["agent.run.finished"].hasNews!(stopped)).toBe(true);
    expect(EVENTS["agent.run.finished"].message(stopped)).toEqual({ title: "Agent run didn't finish", text: "The AI provider says this account is out of credit.", path: "/agent" });
    // Scoring failed after postings were found: the run still finished, with the problem on the end.
    const partly = { ...stopped, newCount: 4, searches: [{ name: "Berlin", newCount: 4, best: null }] };
    expect(EVENTS["agent.run.finished"].message(partly)).toMatchObject({ title: "Agent run finished · 4 new postings", text: "Berlin: 4 new\nThe AI provider says this account is out of credit." });
  });

  it("say which drafts close soon and when, with the way to send them (hunt)", () => {
    expect(
      EVENTS["deadline.soon"].message({
        applications: [
          { id: "a", title: "Designer", company: "Ledgerly", days: 0 },
          { id: "b", title: "Researcher", company: "", days: 1 },
          { id: "c", title: "Engineer", company: "Oaken", days: 3 },
        ],
      }),
    ).toEqual({ title: "3 drafts close soon", text: "Designer at Ledgerly: today\nResearcher: tomorrow\nEngineer at Oaken: in 3 days", path: "/apply" });
    expect(EVENTS["deadline.soon"].message({ applications: [{ id: "a", title: "Designer", company: "Ledgerly", days: 2 }] }).title).toBe("1 draft closes soon");
    expect(EVENTS["deadline.soon"].on).toBe(false);
  });

  it("say who replied about which application, never what the mail says", () => {
    expect(EVENTS["reply.arrived"].message({ applicationId: "a1", from: "Jane at Ledgerly", title: "Senior Product Designer", company: "Ledgerly" })).toEqual({
      title: "A reply from Jane at Ledgerly",
      text: "About Senior Product Designer at Ledgerly.",
      path: "/applications/a1?tab=email",
    });
  });

  it("say which documents New application wrote, never what they say (E31-4)", () => {
    expect(EVENTS["documents.written"].message({ applicationId: "a1", title: "Senior Product Designer", company: "Ledgerly", resume: true, letter: true })).toEqual({
      title: "Your resume and cover letter are ready",
      text: "For Senior Product Designer at Ledgerly. Nothing is sent until you say so.",
      path: "/applications/a1",
    });
    expect(EVENTS["documents.written"].message({ applicationId: "a1", title: "Designer", company: "", resume: true, letter: false }).title).toBe("Your resume is ready");
  });
});
