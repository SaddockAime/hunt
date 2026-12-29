import "server-only";

import { AgentCandidateStatus } from "@/generated/prisma/enums";
import { candidateCoverage } from "@/lib/agent/candidates";
import { DEFAULT_SORT } from "@/lib/applications-list";
import { loadApplicationRows } from "@/lib/applications-data";
import { currentUserId } from "@/lib/current-user";
import { forEachUser } from "@/lib/for-each-user";
import { logServerError } from "@/lib/log";
import { passes } from "@/lib/posting-coverage";
import { prisma } from "@/lib/prisma";
import { canSendMail, publicUrl, sendMail } from "@/lib/server-mail";
import { agentCoversOf } from "@/lib/settings";
import { loadSettings, saveSettings } from "@/lib/settings-data";
import { lastKnownTimeZone } from "@/lib/time-zone";

// The two mails hunt sends a person about their search: new jobs the daily
// search found, and applications that have gone quiet. Both stop with the
// switch in Settings → Emails from hunt.

const EVERY_MS = 60 * 60 * 1000;
/** Follow-up reminders come once a day at most. */
const APART_MS = 20 * 60 * 60 * 1000;

/** Mails the current user, unless they turned hunt's mail off or the copy sends none. */
async function mailUser(subject: string, body: string): Promise<void> {
  if (!canSendMail() || !(await loadSettings()).emailNotices) return;
  const { email } = await prisma.user.findUniqueOrThrow({ where: { id: await currentUserId() }, select: { email: true } });
  const off = `${publicUrl()}/settings?section=emails`;
  await sendMail({ to: email, subject, text: `${body}\n\nTurn these emails off: ${off}\n`, unsubscribe: off });
}

/** Mails how many jobs the run that started at `since` left under Best finds; nothing when none. */
export async function mailNewJobs(since: Date): Promise<void> {
  const scored = await prisma.agentCandidate.findMany({
    where: { createdAt: { gte: since }, status: AgentCandidateStatus.SCORED, skipReason: null },
    select: { covered: true, requirements: true, mustMissing: true },
  });
  const covers = agentCoversOf(await loadSettings());
  const count = scored.filter((candidate) => passes(candidateCoverage(candidate), covers)).length;
  if (count === 0) return;
  const jobs = count === 1 ? "1 new job matches" : `${count} new jobs match`;
  await mailUser(jobs, `${jobs} what you're looking for. See them here:\n\n${publicUrl()}/agent`);
}

/** Mails the applications that went quiet since the last look. */
async function remindQuietApplications(now = new Date()): Promise<void> {
  const settings = await loadSettings();
  if (!canSendMail() || !settings.emailNotices) return;
  const last = settings.quietRemindedAt ? new Date(settings.quietRemindedAt) : new Date(now.getTime() - APART_MS);
  if (now.getTime() - last.getTime() < APART_MS) return;
  const rows = await loadApplicationRows({ archived: false, sort: DEFAULT_SORT }, { now, quietDays: settings.quietDays, timeZone: await lastKnownTimeZone() });
  const quiet = rows.filter((row) => row.flag?.kind === "quiet" && row.flag.due && row.flag.due > last);
  await saveSettings({ quietRemindedAt: now.toISOString() });
  if (quiet.length === 0) return;
  const lines = quiet.map((row) => `- ${[row.role, row.company].filter(Boolean).join(", ")}: ${publicUrl()}/applications/${row.id}`);
  await mailUser(quiet.length === 1 ? "Time to follow up on an application" : `Time to follow up on ${quiet.length} applications`, `No news for a while on:\n\n${lines.join("\n")}`);
}

const globalForNotices = globalThis as unknown as { noticeTimer?: ReturnType<typeof setInterval> };

/** Checks every hour, once per process (dev reloads keep the timer they have). */
export function startNoticeSchedule(): void {
  if (globalForNotices.noticeTimer) return;
  const check = () => void forEachUser("follow-up mail", () => remindQuietApplications()).catch((error: unknown) => logServerError("follow-up mail", error));
  globalForNotices.noticeTimer = setInterval(check, EVERY_MS);
  // Don't keep the process alive just for this.
  globalForNotices.noticeTimer.unref?.();
  check();
}
