import { describe, expect, it } from "vitest";

import type { ApplyItem } from "@/lib/apply-queue";

import { autopilotVerdict, type AutopilotContext, type AutopilotLimits } from "./eligible";

const item = (changes: Partial<ApplyItem> = {}): ApplyItem =>
  ({
    id: "app",
    company: "Ledgerly",
    role: "Designer",
    apply: { way: "EMAIL", email: "jobs@ledgerly.com", url: "", said: true },
    email: { to: "jobs@ledgerly.com", subject: "Designer", body: "Dear team," },
    safety: { verdict: "clear", flags: [] },
    employer: null,
    fit: { hit: 3, total: 4 },
    deadlineDay: null,
    ...changes,
  }) as ApplyItem;
const limits: AutopilotLimits = { covers: "two-thirds", sites: true };
const context: AutopilotContext = { allowed: true, blocked: false, canEmail: true, canFillForms: true, today: "2026-12-23" };
const why = (verdict: ReturnType<typeof autopilotVerdict>) => (verdict.ok ? "ok" : verdict.why);

describe("autopilotVerdict (hunt)", () => {
  it("sends an email application that passes every rule", () => {
    expect(autopilotVerdict(item(), limits, context)).toEqual({ ok: true, way: "EMAIL", url: "" });
  });

  it("asks for the user's yes last, so only for what could go", () => {
    expect(autopilotVerdict(item(), limits, { ...context, allowed: false })).toMatchObject({ ok: false, ask: true });
    expect(autopilotVerdict(item({ safety: { verdict: "scam", flags: [] } }), limits, { ...context, allowed: false })).not.toHaveProperty("ask");
  });

  it("leaves scams, postings to check, flagged employers, blocked companies and unchecked postings to the user", () => {
    expect(why(autopilotVerdict(item({ safety: { verdict: "scam", flags: [] } }), limits, context))).toMatch(/scam/);
    expect(why(autopilotVerdict(item({ safety: { verdict: "check", flags: [] } }), limits, context))).toMatch(/look at it first/);
    expect(why(autopilotVerdict(item({ safety: null }), limits, context))).toMatch(/no posting text/);
    expect(why(autopilotVerdict(item({ employer: { flags: [{ code: "new-domain", level: "caution", text: "" }] } as unknown as ApplyItem["employer"] }), limits, context))).toMatch(/Check this employer/);
    expect(why(autopilotVerdict(item(), limits, { ...context, blocked: true }))).toMatch(/never to see/);
    expect(why(autopilotVerdict(item({ fit: null }), limits, context))).toMatch(/hasn't been checked/);
  });

  it("keeps to the user's level and the closing date", () => {
    expect(why(autopilotVerdict(item({ fit: { hit: 1, total: 4 } }), limits, context))).toBe("It covers 1 of 4 of what they ask, under your autopilot level.");
    expect(autopilotVerdict(item({ fit: { hit: 2, total: 3 } }), limits, context).ok).toBe(true);
    expect(why(autopilotVerdict(item({ deadlineDay: "2026-12-22" }), limits, context))).toMatch(/closing date has passed/);
    expect(autopilotVerdict(item({ deadlineDay: "2026-12-23" }), limits, context).ok).toBe(true);
  });

  it("needs a way to send the email, and an email to send", () => {
    expect(why(autopilotVerdict(item(), limits, { ...context, canEmail: false }))).toMatch(/Connect Gmail or your mailbox/);
    expect(why(autopilotVerdict(item({ email: null }), limits, context))).toMatch(/Write the email first/);
    expect(why(autopilotVerdict(item({ email: { to: "", subject: "Designer", body: "Hi" } }), limits, context))).toMatch(/no address/);
    expect(why(autopilotVerdict(item({ email: { to: "jobs@ledgerly.com", subject: "", body: "Hi" } }), limits, context))).toMatch(/subject and a message/);
  });

  it("fills in forms only on the known job sites, in the desktop app, when the user allows it", () => {
    const site = item({ apply: { way: "SITE", email: "", url: "https://jobs.lever.co/acme/0f8fad5b-d9cb-469f-a165-70867728950e", said: true } });
    expect(autopilotVerdict(site, limits, context)).toEqual({ ok: true, way: "SITE", url: "https://jobs.lever.co/acme/0f8fad5b-d9cb-469f-a165-70867728950e/apply" });
    expect(why(autopilotVerdict(site, { ...limits, sites: false }, context))).toMatch(/off in autopilot's settings/);
    expect(why(autopilotVerdict(site, limits, { ...context, canFillForms: false }))).toMatch(/Only the desktop app/);
    expect(why(autopilotVerdict(item({ apply: { way: "SITE", email: "", url: "https://careers.example.com/1", said: true } }), limits, context))).toBe(
      "Autopilot only fills in forms on Greenhouse, Lever, Ashby, Workable, Recruitee and Teamtailor.",
    );
    expect(why(autopilotVerdict(item({ apply: { way: "UNKNOWN", email: "", url: "", said: false } }), limits, context))).toMatch(/can't tell how/);
  });
});
