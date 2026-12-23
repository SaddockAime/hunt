import "server-only";

import type { AutopilotSend } from "@/generated/prisma/client";
import { AutopilotStatus } from "@/generated/prisma/enums";
import type { ApplyQueue } from "@/lib/apply-queue";
import { addDays, dayOf, startOfDay } from "@/lib/calendar-view";
import { googleConnection } from "@/lib/google/account";
import { sendingRoute } from "@/lib/mail/route";
import { applicationSender } from "@/lib/mail/sender";
import { prisma } from "@/lib/prisma";
import type { Covers } from "@/lib/posting-coverage";
import type { SettingsData } from "@/lib/settings";
import { loadSettings } from "@/lib/settings-data";
import { lastKnownTimeZone } from "@/lib/time-zone";

import { ADAPTER_NAMES } from "./form/adapters";
import { formsAvailable } from "./form/desktop";
import { loadVerdicts, readReport } from "./queue";
import type { AutopilotReport } from "./report";

// hunt: what the screens show of autopilot: its settings, where each approved draft stands with it,
// and the day's summary.

/** Where an application stands with autopilot, as the screens say it. */
export type AutopilotState =
  | { state: "queued"; sendAt: string }
  | { state: "sending" }
  | { state: "sent"; at: string; report: AutopilotReport }
  | { state: "needs-you"; reason: string; report: AutopilotReport }
  | { state: "stopped"; reason: string }
  /** Not queued: why not, and whether the user's yes is all it waits for. */
  | { state: "skipped"; why: string; ask: boolean }
  /** May go: the next check queues it. */
  | { state: "eligible" };

function stateOf(row: AutopilotSend): AutopilotState {
  switch (row.status) {
    case AutopilotStatus.QUEUED:
      return { state: "queued", sendAt: row.sendAt.toISOString() };
    case AutopilotStatus.SENDING:
      return { state: "sending" };
    case AutopilotStatus.SENT:
      return { state: "sent", at: (row.finishedAt ?? row.updatedAt).toISOString(), report: readReport(row) };
    case AutopilotStatus.NEEDS_YOU:
      return { state: "needs-you", reason: row.reason, report: readReport(row) };
    case AutopilotStatus.STOPPED:
      return { state: "stopped", reason: row.reason };
  }
}

/** Autopilot's settings, as Settings → Job agent shows them. */
export type AutopilotSettingsView = {
  on: boolean;
  accepted: boolean;
  sites: boolean;
  privacy: boolean;
  dailyCap: number;
  covers: Covers;
  undoMinutes: number;
  /** Who emails go out as; null when neither Gmail nor a mailbox can send. */
  sender: string | null;
  /** The desktop app on this computer, which can fill in forms. */
  canFillForms: boolean;
  siteNames: string[];
};

export async function loadAutopilotSettings(settings?: SettingsData): Promise<AutopilotSettingsView> {
  const [saved, google, route] = await Promise.all([settings ?? loadSettings(), googleConnection(), sendingRoute()]);
  const sender = applicationSender("", route, google);
  return {
    on: saved.autopilotOn,
    accepted: saved.autopilotAcceptedAt !== null,
    sites: saved.autopilotSites,
    privacy: saved.autopilotPrivacy,
    dailyCap: saved.autopilotDailyCap,
    covers: saved.autopilotCovers,
    undoMinutes: saved.autopilotUndoMinutes,
    // Without a name, the sender is the bare address.
    sender: sender.from,
    canFillForms: formsAvailable(),
    siteNames: ADAPTER_NAMES,
  };
}

/** Each ready draft's state with autopilot, for To apply; empty while autopilot is off and nothing of its waits. */
export async function loadAutopilotStates(loaded: ApplyQueue, now = new Date()): Promise<{ on: boolean; states: Record<string, AutopilotState> }> {
  const settings = await loadSettings();
  const { queue, verdicts } = await loadVerdicts(settings, now, loaded);
  const rows = await prisma.autopilotSend.findMany({ where: { applicationId: { in: queue.ready.map((item) => item.id) } } });
  const byApplication = new Map(rows.map((row) => [row.applicationId, row]));
  const states: Record<string, AutopilotState> = {};
  for (const item of queue.ready) {
    const row = byApplication.get(item.id);
    if (row) states[item.id] = stateOf(row);
    else if (settings.autopilotOn) {
      const verdict = verdicts.get(item.id);
      states[item.id] = !verdict || verdict.ok ? { state: "eligible" } : { state: "skipped", why: verdict.why, ask: verdict.ask === true };
    }
  }
  return { on: settings.autopilotOn, states };
}

/** One application's state, for its page; null when autopilot has nothing of it. */
export async function loadAutopilotState(applicationId: string): Promise<AutopilotState | null> {
  const row = await prisma.autopilotSend.findUnique({ where: { applicationId } });
  return row ? stateOf(row) : null;
}

export type AutopilotEntry = { applicationId: string; title: string; company: string; state: AutopilotState };

/** The day's summary for the dashboard: what went out today, what waits to go, and what waits for the user. */
export async function loadAutopilotToday(now = new Date()): Promise<{ on: boolean; sent: AutopilotEntry[]; waiting: AutopilotEntry[]; needsYou: AutopilotEntry[] } | null> {
  const settings = await loadSettings();
  const timeZone = await lastKnownTimeZone();
  const today = dayOf(now, timeZone);
  const rows = await prisma.autopilotSend.findMany({
    where: {
      OR: [
        { status: { in: [AutopilotStatus.QUEUED, AutopilotStatus.SENDING, AutopilotStatus.NEEDS_YOU] } },
        { status: AutopilotStatus.SENT, finishedAt: { gte: startOfDay(today, timeZone), lt: startOfDay(addDays(today, 1), timeZone) } },
      ],
      application: { archivedAt: null },
    },
    orderBy: { sendAt: "asc" },
    include: { application: { select: { title: true, role: true, company: true } } },
  });
  if (!settings.autopilotOn && rows.length === 0) return null;
  const entry = (row: (typeof rows)[number]): AutopilotEntry => ({
    applicationId: row.applicationId,
    title: row.application.role.trim() || row.application.title.trim() || "Untitled application",
    company: row.application.company.trim(),
    state: stateOf(row),
  });
  return {
    on: settings.autopilotOn,
    sent: rows.filter((row) => row.status === AutopilotStatus.SENT).map(entry),
    waiting: rows.filter((row) => row.status === AutopilotStatus.QUEUED || row.status === AutopilotStatus.SENDING).map(entry),
    needsYou: rows.filter((row) => row.status === AutopilotStatus.NEEDS_YOU).map(entry),
  };
}
