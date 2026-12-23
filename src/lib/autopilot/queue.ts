import "server-only";

import type { AutopilotSend } from "@/generated/prisma/client";
import { AutopilotStatus } from "@/generated/prisma/enums";
import { ActionError } from "@/lib/action";
import { recordEvent } from "@/lib/application-events";
import { loadApplyQueue, type ApplyQueue } from "@/lib/apply-queue";
import { addDays, dayOf, startOfDay } from "@/lib/calendar-view";
import { lockForTransaction } from "@/lib/db-lock";
import { companyKey } from "@/lib/dedupe";
import { googleConnection } from "@/lib/google/account";
import { sendingRoute } from "@/lib/mail/route";
import { applicationSender } from "@/lib/mail/sender";
import { prisma } from "@/lib/prisma";
import { blockedCompanyKeys } from "@/lib/safety/blocked";
import type { SettingsData } from "@/lib/settings";
import { loadSettings } from "@/lib/settings-data";
import { lastKnownTimeZone } from "@/lib/time-zone";

import { autopilotVerdict, type AutopilotVerdict } from "./eligible";
import { formsAvailable } from "./form/desktop";
import { autopilotReportSchema, EMPTY_REPORT, type AutopilotReport } from "./report";

// hunt: autopilot's queue. An approved draft it may send gets one AutopilotSend row, which waits until
// its sendAt so the user can stop it; then it's claimed, once, and goes out, or waits for the user.
// A send is never retried on its own: a row left SENDING by a restart waits for the user.

const AUTOPILOT_LOCK = 621746010;
/** Sends are spread out, one every two minutes at most. */
const SPACING_MS = 2 * 60 * 1000;

/** Each ready draft's verdict, with the queue they're from. */
export async function loadVerdicts(settings: SettingsData, now = new Date(), loaded?: ApplyQueue): Promise<{ queue: ApplyQueue; verdicts: Map<string, AutopilotVerdict> }> {
  const [queue, blocked, google, route, timeZone] = await Promise.all([loaded ?? loadApplyQueue(now), blockedCompanyKeys(), googleConnection(), sendingRoute(), lastKnownTimeZone()]);
  const ids = queue.ready.map((item) => item.id);
  // A yes for one draft, or an approval from when autopilot was turned on; approvals from before never count.
  const approvedSince = settings.autopilotSince ? [{ kind: "APPROVED", at: { gte: new Date(settings.autopilotSince) } }] : [];
  const consents = await prisma.applicationEvent.findMany({ where: { applicationId: { in: ids }, OR: [{ kind: "AUTOPILOT_ALLOWED" }, ...approvedSince] }, select: { applicationId: true } });
  const allowed = new Set(consents.map((event) => event.applicationId));
  const canEmail = applicationSender("", route, google).from !== null;
  const today = dayOf(now, timeZone);
  const limits = { covers: settings.autopilotCovers, sites: settings.autopilotSites };
  const verdicts = new Map(
    queue.ready.map((item) => [
      item.id,
      autopilotVerdict(item, limits, { allowed: allowed.has(item.id), blocked: blocked.has(companyKey(item.company)), canEmail, canFillForms: formsAvailable(), today }),
    ]),
  );
  return { queue, verdicts };
}

/** Queues the drafts autopilot may send, up to the day's cap, each after the wait the user chose. */
export async function queueEligible(now = new Date()): Promise<number> {
  const settings = await loadSettings();
  if (!settings.autopilotOn) return 0;
  const { queue, verdicts } = await loadVerdicts(settings, now);
  const eligible = queue.ready.flatMap((item) => {
    const verdict = verdicts.get(item.id);
    return verdict?.ok ? [{ id: item.id, way: verdict.way }] : [];
  });
  if (eligible.length === 0) return 0;

  const timeZone = await lastKnownTimeZone();
  const today = dayOf(now, timeZone);
  return prisma.$transaction(async (tx) => {
    // One check at a time: under the lock, what's queued already is what it is.
    await lockForTransaction(tx, AUTOPILOT_LOCK);
    const known = new Set((await tx.autopilotSend.findMany({ where: { applicationId: { in: eligible.map((item) => item.id) } }, select: { applicationId: true } })).map((row) => row.applicationId));
    const candidates = eligible.filter((item) => !known.has(item.id));
    const used = await tx.autopilotSend.count({
      where: { createdAt: { gte: startOfDay(today, timeZone), lt: startOfDay(addDays(today, 1), timeZone) }, status: { not: AutopilotStatus.STOPPED } },
    });
    const last = await tx.autopilotSend.findFirst({ where: { status: AutopilotStatus.QUEUED }, orderBy: { sendAt: "desc" }, select: { sendAt: true } });
    let sendAt = Math.max(now.getTime() + settings.autopilotUndoMinutes * 60_000, (last?.sendAt.getTime() ?? 0) + SPACING_MS);
    let queued = 0;
    for (const candidate of candidates.slice(0, Math.max(0, settings.autopilotDailyCap - used))) {
      await tx.autopilotSend.create({ data: { applicationId: candidate.id, way: candidate.way, sendAt: new Date(sendAt) } });
      sendAt += SPACING_MS;
      queued += 1;
    }
    return queued;
  });
}

/** The next send that's due, claimed so nothing else sends it; null when none is. */
export async function claimDue(now = new Date()): Promise<AutopilotSend | null> {
  const due = await prisma.autopilotSend.findFirst({ where: { status: AutopilotStatus.QUEUED, sendAt: { lte: now } }, orderBy: { sendAt: "asc" } });
  if (!due) return null;
  const { count } = await prisma.autopilotSend.updateMany({ where: { id: due.id, status: AutopilotStatus.QUEUED }, data: { status: AutopilotStatus.SENDING, startedAt: now } });
  return count === 1 ? { ...due, status: AutopilotStatus.SENDING, startedAt: now } : null;
}

/** Ends a claimed send: sent, waiting for the user with why, or stopped. */
export async function finishSend(id: string, status: "SENT" | "NEEDS_YOU" | "STOPPED", reason = "", report: Partial<AutopilotReport> = {}, now = new Date()): Promise<void> {
  await prisma.autopilotSend.update({ where: { id }, data: { status, reason, report: { ...EMPTY_REPORT, ...report }, finishedAt: now } });
}

export const readReport = (row: Pick<AutopilotSend, "report">): AutopilotReport => autopilotReportSchema.parse(row.report ?? {});

/** "Stop": a queued send doesn't go out. */
export async function stopSend(applicationId: string, reason = "You stopped it.", now = new Date()): Promise<"stopped" | "sending" | "none"> {
  const { count } = await prisma.autopilotSend.updateMany({ where: { applicationId, status: AutopilotStatus.QUEUED }, data: { status: AutopilotStatus.STOPPED, reason, finishedAt: now } });
  if (count > 0) return "stopped";
  const row = await prisma.autopilotSend.findUnique({ where: { applicationId }, select: { status: true } });
  return row?.status === AutopilotStatus.SENDING ? "sending" : "none";
}

/** "Send now": a queued send goes at the next check. */
export async function sendNow(applicationId: string, now = new Date()): Promise<boolean> {
  const { count } = await prisma.autopilotSend.updateMany({ where: { applicationId, status: AutopilotStatus.QUEUED }, data: { sendAt: now } });
  return count > 0;
}

/** "Let autopilot try again": after the user fixed what it waited for, with a new wait. Never after it may have gone. */
export async function retrySend(applicationId: string, now = new Date()): Promise<void> {
  const [row, settings] = await Promise.all([prisma.autopilotSend.findUnique({ where: { applicationId } }), loadSettings()]);
  if (!settings.autopilotOn) throw new ActionError("Autopilot is off. Turn it on in Settings → Job agent first.");
  if (!row || (row.status !== AutopilotStatus.NEEDS_YOU && row.status !== AutopilotStatus.STOPPED)) throw new ActionError("There's nothing of autopilot's to try again.");
  if (readReport(row).maybeSent) throw new ActionError("It may have gone out already, so autopilot won't send it again. Check first, then apply yourself if it didn't.");
  // Deleted, so the next check queues it again when it may go, within the day's cap.
  await prisma.$transaction(async (tx) => {
    await tx.autopilotSend.delete({ where: { id: row.id } });
    await recordEvent(tx, applicationId, "AUTOPILOT_ALLOWED", null, now);
  });
}

/** "Let autopilot send it": the user's yes for one draft. */
export async function allowAutopilot(applicationId: string, now = new Date()): Promise<void> {
  const known = await prisma.applicationEvent.count({ where: { applicationId, kind: "AUTOPILOT_ALLOWED" } });
  if (known === 0) await recordEvent(prisma, applicationId, "AUTOPILOT_ALLOWED", null, now);
}

/** Turning autopilot off stops every queued send. */
export async function stopAllQueued(now = new Date()): Promise<number> {
  const { count } = await prisma.autopilotSend.updateMany({ where: { status: AutopilotStatus.QUEUED }, data: { status: AutopilotStatus.STOPPED, reason: "Autopilot was turned off.", finishedAt: now } });
  return count;
}

/** After a restart: a send that was going out may have gone, so it waits for the user instead of going again. */
export async function recoverInterruptedSends(now = new Date()): Promise<number> {
  const { count } = await prisma.autopilotSend.updateMany({
    where: { status: AutopilotStatus.SENDING },
    data: {
      status: AutopilotStatus.NEEDS_YOU,
      reason: "hunt stopped while this was going out, so it may have gone. Check your Sent folder or the employer's confirmation email before applying yourself.",
      report: { ...EMPTY_REPORT, maybeSent: true },
      finishedAt: now,
    },
  });
  return count;
}

/**
 * The user sends it themselves: a queued send stops, and one going out right now means theirs must
 * wait, so the employer doesn't get it twice.
 */
export async function takeOverFromAutopilot(applicationId: string): Promise<void> {
  if ((await stopSend(applicationId, "You took it over yourself.")) === "sending") throw new ActionError("Autopilot is sending this one right now. Wait a moment, then look again.");
}
