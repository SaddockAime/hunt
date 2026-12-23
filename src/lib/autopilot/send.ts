import "server-only";

import type { AutopilotSend } from "@/generated/prisma/client";
import { ApplicationStatus, SentVia } from "@/generated/prisma/enums";
import type { AnswerItem } from "@/lib/answers";
import type { ApplyItem } from "@/lib/apply-queue";
import { GoogleError } from "@/lib/google/errors";
import { PRINTED, sendApplicationEmail } from "@/lib/google/send";
import { logServerError } from "@/lib/log";
import { emit } from "@/lib/notifications/notify";
import { renderPdf } from "@/lib/pdf/render";
import { prisma } from "@/lib/prisma";
import { loadSettings } from "@/lib/settings-data";
import { applyStatusChange } from "@/lib/status-changes";
import { robotsAllowed } from "@/lib/startups/robots";

import { adapterFor } from "./form/adapters";
import { closeForm, fillForm, openForm, submitForm, type FormFile } from "./form/desktop";
import { comboHolds, fillPlan, type Fill } from "./form/plan";
import { pageProblem, ROBOT_CHECK, ROBOT_CHECK_AFTER, submittedPage } from "./form/signals";
import type { PageSnapshot } from "./form/snapshot";
import { claimDue, finishSend, loadVerdicts } from "./queue";
import type { AutopilotReport } from "./report";

// hunt: autopilot sending one claimed application, by email or on the employer's form. Whatever
// happens, the row ends SENT, NEEDS_YOU with what to do, or STOPPED; nothing is tried twice.

type Outcome = { status: "SENT" | "NEEDS_YOU" | "STOPPED"; reason: string; report: Partial<AutopilotReport> };

const needsYou = (reason: string, report: Partial<AutopilotReport> = {}): Outcome => ({ status: "NEEDS_YOU", reason, report });

async function sendEmail(item: ApplyItem): Promise<Outcome> {
  try {
    const sent = await sendApplicationEmail(item.id, { by: "autopilot" });
    return { status: "SENT", reason: "", report: { attachments: sent.attachments } };
  } catch (error) {
    // Gmail's and the mailbox's own words say what to fix; anything else may have happened after it went.
    if (error instanceof GoogleError) return needsYou(error.message, { maybeSent: /was sent/.test(error.message) });
    logServerError("autopilot email", error);
    return needsYou("Something went wrong while sending, and hunt can't tell whether it went. Check your Sent folder before sending it yourself.", { maybeSent: true });
  }
}

/** The PDFs, as the form will name them. */
async function formFiles(item: ApplyItem): Promise<{ resume?: FormFile; letter?: FormFile }> {
  const files: { resume?: FormFile; letter?: FormFile } = {};
  for (const { path } of PRINTED) {
    const name = path === "resume" ? item.files.resume : item.files.letter;
    if (name) files[path] = { name, data: Buffer.from(await renderPdf(`/print/${path}/${item.id}`)).toString("base64") };
  }
  return files;
}

/** Text the page holds as typed, but for the spaces, dashes, dots and brackets a page adds or takes out, as in a phone number. */
const sameText = (held: string, typed: string) => held === typed || held.replace(/[\s().-]/g, "") === typed.replace(/[\s().-]/g, "");

/** The fills the page shows back, by what it now holds; the ones it doesn't are left for the user. */
function notTaken(fills: readonly Fill[], page: PageSnapshot): string[] {
  const values = new Map(page.controls.map((control) => [control.ref, control.value]));
  return fills.flatMap((fill) => {
    const held = values.get(fill.ref)?.trim() ?? "";
    const { action } = fill;
    const took =
      action.kind === "file" ? held !== "" : action.kind === "check" ? held === "on" : action.kind === "combo" ? comboHolds(action.match, held) : sameText(held, action.value.trim());
    return took ? [] : [fill.label];
  });
}

/** Why a form the site sent to a company's own address can't be used there: that address's robots.txt says no. */
async function movedAndBarred(asked: string, landed: string): Promise<string | null> {
  if (new URL(asked).host === new URL(landed).host || (await robotsAllowed(landed))) return null;
  return `${new URL(landed).host} asks programs not to use this page, so apply there yourself.`;
}

async function sendForm(item: ApplyItem, row: AutopilotSend, url: string, answers: readonly AnswerItem[], privacy: boolean): Promise<Outcome> {
  const site = adapterFor(url);
  if (!site) return needsYou("This isn't a job site autopilot fills in forms on.");
  const { adapter } = site;
  if (!(await robotsAllowed(url))) return needsYou(`${adapter.name} asks programs not to use this page, so apply there yourself.`);

  const session = row.id;
  const report: Partial<AutopilotReport> = { site: adapter.name };
  try {
    const opened = await openForm(session, url);
    const problem = pageProblem(opened, adapter) ?? (await movedAndBarred(url, opened.url));
    if (problem) {
      await closeForm(session);
      return needsYou(problem, report);
    }
    const plan = fillPlan(opened, adapter, { basics: item.basics, company: item.company, answers, files: { resume: item.hasResume, letter: item.hasLetter }, letterText: item.letter, privacy });
    const filled = await fillForm(session, plan.fills, await formFiles(item));
    const missing = [...plan.missing, ...notTaken(plan.fills, filled)];
    Object.assign(report, { filled: plan.fills.map((fill) => fill.label), missing, kept: true });
    if (opened.captcha || filled.captcha) return needsYou(ROBOT_CHECK, report);
    if (missing.length > 0) return needsYou(`${missing.length === 1 ? "One question needs" : `${missing.length} questions need`} you: ${missing.join("; ")}. The rest is filled in.`, report);

    const after = await submitForm(session);
    if (!submittedPage(after, adapter) && after.captcha) return needsYou(ROBOT_CHECK_AFTER, report);
    if (!submittedPage(after, adapter)) {
      return needsYou("Autopilot pressed Submit, but the site didn't show its thank-you page. Check your email for their confirmation before applying again.", { ...report, maybeSent: true });
    }
    await closeForm(session);
    await applyStatusChange(prisma, item.id, ApplicationStatus.SENT, new Date(), { sentVia: SentVia.PORTAL, by: "autopilot" });
    return { status: "SENT", reason: "", report: { ...report, kept: false } };
  } catch (error) {
    logServerError("autopilot form", error);
    await closeForm(session);
    return needsYou(`Autopilot couldn't finish the form on ${adapter.name}. Apply there yourself.`, { ...report, kept: false });
  }
}

/** Sends one claimed row, after checking once more that it may still go. */
async function runSend(row: AutopilotSend, now = new Date()): Promise<Outcome> {
  const settings = await loadSettings();
  if (!settings.autopilotOn) return { status: "STOPPED", reason: "Autopilot was turned off.", report: {} };
  const { queue, verdicts } = await loadVerdicts(settings, now);
  const item = queue.ready.find((entry) => entry.id === row.applicationId);
  if (!item) return { status: "STOPPED", reason: "It's no longer a draft waiting to go out.", report: {} };
  const verdict = verdicts.get(item.id);
  if (!verdict?.ok) return needsYou(verdict?.why ?? "It can't go out right now.");
  return verdict.way === "EMAIL" ? sendEmail(item) : sendForm(item, row, verdict.url, queue.answers, settings.autopilotPrivacy);
}

const globalForAutopilot = globalThis as unknown as { autopilotSending?: boolean };

/** Sends what's due, one at a time; a second call while one is going out does nothing. */
export async function sendDue(now = new Date()): Promise<number> {
  if (globalForAutopilot.autopilotSending) return 0;
  globalForAutopilot.autopilotSending = true;
  let sent = 0;
  try {
    for (let row = await claimDue(now); row; row = await claimDue(now)) {
      const outcome = await runSend(row, now).catch((error: unknown): Outcome => {
        logServerError("autopilot", error);
        return needsYou("Something went wrong, and hunt can't tell whether it went. Check before applying yourself.", { maybeSent: true });
      });
      await finishSend(row.id, outcome.status, outcome.reason, outcome.report);
      await announce(row.applicationId, outcome);
      if (outcome.status === "SENT") sent += 1;
    }
  } finally {
    globalForAutopilot.autopilotSending = false;
  }
  return sent;
}

/** A notification for what happened, in hunt's own words: never the form's questions, the page's or the email's text. */
async function announce(applicationId: string, outcome: Outcome): Promise<void> {
  if (outcome.status === "STOPPED") return;
  const application = await prisma.application.findUnique({ where: { id: applicationId }, select: { title: true, role: true, company: true, sentVia: true } });
  if (!application) return;
  const title = application.role.trim() || application.title.trim() || "An application";
  if (outcome.status === "SENT") {
    await emit("autopilot.sent", { applicationId, title, company: application.company, via: application.sentVia === SentVia.PORTAL ? "site" : "email" });
    return;
  }
  const missing = outcome.report.missing?.length ?? 0;
  const why = missing > 0 ? `${missing === 1 ? "A question" : `${missing} questions`} on the form need you; the rest is filled in.` : outcome.reason;
  await emit("autopilot.needs-you", { applicationId, title, company: application.company, why });
}
