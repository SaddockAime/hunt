import type { ApplyItem } from "@/lib/apply-queue";
import { emailAddresses } from "@/lib/application-email";
import { passes, type Covers } from "@/lib/posting-coverage";

import { adapterFor, ADAPTER_NAMES } from "./form/adapters";

// hunt: whether autopilot may send an approved draft, or why it leaves it to the user. The same
// answer is given when it's queued and again just before it goes out, and the screens show the reason.

export type AutopilotLimits = { covers: Covers; sites: boolean };

export type AutopilotContext = {
  /** The user let autopilot send it: approved after autopilot was on, or "Let autopilot send it". */
  allowed: boolean;
  /** The company is on the "Never show this company" list. */
  blocked: boolean;
  /** Gmail or a mailbox can send. */
  canEmail: boolean;
  /** The desktop app on this computer can fill in forms. */
  canFillForms: boolean;
  /** Today, "2026-12-23", in the user's time zone. */
  today: string;
};

/** May go, the way it goes; or why not, with `ask` when the user's yes is all it waits for. */
export type AutopilotVerdict = { ok: true; way: "EMAIL" | "SITE"; url: string } | { ok: false; why: string; ask?: true };

const no = (why: string): AutopilotVerdict => ({ ok: false, why });

const LIST = `${ADAPTER_NAMES.slice(0, -1).join(", ")} and ${ADAPTER_NAMES.at(-1)}`;

/** Whether autopilot may send it; asked for the user's yes last, so it's only asked for what could go. */
export function autopilotVerdict(item: ApplyItem, limits: AutopilotLimits, context: AutopilotContext): AutopilotVerdict {
  const verdict = rulesVerdict(item, limits, context);
  if (verdict.ok && !context.allowed) return { ok: false, why: "Autopilot sends only what you approve after turning it on, or let it send here.", ask: true };
  return verdict;
}

function rulesVerdict(item: ApplyItem, limits: AutopilotLimits, context: Omit<AutopilotContext, "allowed">): AutopilotVerdict {
  if (context.blocked) return no("It's from a company you chose never to see.");
  if (!item.safety) return no("There's no posting text to check for the signs of a scam, so it's yours to send.");
  if (item.safety.verdict === "scam") return no("It looks like a scam, so autopilot leaves it to you.");
  if (item.safety.verdict === "check") return no("The scam check says to look at it first, so it's yours to send.");
  if (item.employer?.flags.some((flag) => flag.level !== "good")) return no("Check this employer found something to look at, so it's yours to send.");
  if (!item.fit || item.fit.total === 0) return no("It hasn't been checked against your profile yet.");
  if (!passes({ ...item.fit, mustMissing: 0 }, limits.covers)) return no(`It covers ${item.fit.hit} of ${item.fit.total} of what they ask, under your autopilot level.`);
  if (item.deadlineDay && item.deadlineDay < context.today) return no("Its closing date has passed.");

  if (item.apply.way === "EMAIL") {
    if (!context.canEmail) return no("Connect Gmail or your mailbox so autopilot can send emails.");
    if (!item.email) return no("Write the email first, on the application's Email tab.");
    if (emailAddresses(item.email.to).length === 0) return no("The email has no address to send it to.");
    if (!item.email.subject.trim() || !item.email.body.trim()) return no("The email needs a subject and a message.");
    return { ok: true, way: "EMAIL", url: "" };
  }
  if (item.apply.way === "SITE") {
    if (!limits.sites) return no("Filling in job sites' forms is off in autopilot's settings.");
    if (!context.canFillForms) return no("Only the desktop app on this computer fills in job sites' forms.");
    const site = adapterFor(item.apply.url);
    if (!site) return no(`Autopilot only fills in forms on ${LIST}.`);
    return { ok: true, way: "SITE", url: site.applyUrl };
  }
  return no("hunt can't tell how this posting wants applications. Say so on the application.");
}
