import { ApplicationStatus, FunnelStage, type SentVia } from "@/generated/prisma/enums";
import { applicationFlag, daysQuiet, flagInLine } from "@/lib/application-flag";
import { dayOf } from "@/lib/calendar-view";
import { daysBetween, formatDay, formatShortCalendarDate } from "@/lib/dates";
import { FUNNEL_STAGES, STATUSES } from "@/lib/status";

// Every dashboard figure (E9-6, PRD §6.7 and §8), worked out on the server
// from the applications, so the dashboard only draws them.

/** What the dashboard needs to know about an application. */
export type DashboardApplication = {
  id: string;
  company: string;
  role: string;
  status: ApplicationStatus;
  furthestStage: FunnelStage | null;
  archived: boolean;
  /** Calendar date at UTC midnight. */
  deadline: Date | null;
  /** When its status last changed; null when it never did. */
  lastStatusChange: Date | null;
  sentAt: Date | null;
  /** The next interview, while in Interview (E9-9). */
  nextInterviewAt: Date | null;
  /** Its latest email, either way (E29-7), or "I sent it" (E30-8); null without one. */
  lastContactAt?: Date | null;
  /** The offer's Decide by (E30-7), at UTC midnight. */
  decideBy?: Date | null;
  /** hunt: an app connected to hunt says it was sent, and the user hasn't answered. */
  sentSuggested?: boolean;
  /** hunt: where its job was found, as "What's working" names it: a portal's name, "Startups", or "Added by hand". */
  source?: string;
  /** hunt: the job agent prepared it; otherwise the user started it. */
  byAgent?: boolean;
  /** hunt: how it went out, when the user said. */
  sentVia?: SentVia | null;
  createdAt: Date;
  updatedAt: Date;
};

/**
 * Where an application that went no further than a stage is now: still
 * open, rejected, declined, or archived while it was still open.
 */
export type FunnelOutcome = "open" | "rejected" | "declined" | "archived";
/** The outcomes, in the order the funnel draws them. */
export const FUNNEL_OUTCOMES: readonly FunnelOutcome[] = ["open", "rejected", "declined", "archived"];

export type FunnelStep = {
  stage: FunnelStage;
  count: number;
  /** Percent of the previous stage, rounded; null for Sent or when the previous stage is empty. */
  conversion: number | null;
  /**
   * The applications that got this far and no further, by outcome. Accepted
   * is the end of the funnel, so it has none: they all count as accepted.
   */
  stopped: Record<FunnelOutcome, number>;
};

/** One thing that needs the user (E28-4), as a row of Needs you. */
export type NeedsYouItem = {
  id: string;
  company: string;
  role: string;
  status: ApplicationStatus;
  /** What it's about: "Still a draft.", "Interview.", "A reply is waiting: …". */
  reason: string;
  /** When it's due, as the row says it: "apply by Thu 1 Oct", "tomorrow at 09:30", "quiet for 14 days"; null when it has no date. */
  due: string | null;
  /** Due this week or overdue: drawn in the warning colour, and counted in "N things need you this week". */
  soon: boolean;
  /** The row's button. */
  action: "Answer" | "Review offer" | "Prepare" | "Finish draft" | "Follow up" | "Update" | "Add the date" | "Confirm";
  /** Where the button opens, when not the application's first tab. */
  tab?: "conversation";
};

/** hunt: one line of "What's working": the applications sent from one place, by one hand or one way, and how they did. */
export type WorkingRow = { label: string; sent: number; heardBack: number; interviews: number };

/** hunt: "What's working": the period's sent applications, counted three ways. */
export type Working = {
  /** By where the job was found. */
  bySource: WorkingRow[];
  /** By who started the application: the user, or the job agent. */
  byOrigin: WorkingRow[];
  /** By how it went out. */
  byWay: WorkingRow[];
};

/** One week of the activity chart (E9-8): applications started and sent in it. */
export type WeekActivity = {
  /** The Monday the week starts on, in the user's time zone, as a calendar date (UTC midnight). */
  start: Date;
  /**
   * That Monday as the chart says it, "8 Dec" (or "29 Dec 2025" in another
   * year), made on the server: the browser shows it as given, so a browser
   * in another time zone can't render a different day (hunt: React #418).
   */
  label: string;
  created: number;
  sent: number;
};

/** The dashboard's time filter (E9-8, DSH-7). */
export const DASHBOARD_PERIODS = [
  { value: "30d", label: "Last 30 days", days: 30 },
  { value: "90d", label: "Last 90 days", days: 90 },
  { value: "all", label: "All time", days: null },
] as const;
export type DashboardPeriod = (typeof DASHBOARD_PERIODS)[number]["value"];

/** "30d" from `?period=`, or null for anything else. */
export function periodFromParam(value: unknown): DashboardPeriod | null {
  return DASHBOARD_PERIODS.find((period) => period.value === value)?.value ?? null;
}

/** The activity chart shows at most a year of weeks. */
const MAX_WEEKS = 52;

export type DashboardFigures = {
  /** Every application, whatever the period: none at all means the welcome. */
  total: number;
  /** How many applications are in each status now, all eight. */
  byStatus: Record<ApplicationStatus, number>;
  /**
   * Sent → Accepted by the furthest stage reached, so closed applications
   * count where they got to (DSH-3), and how the ones that stopped ended.
   */
  funnel: FunnelStep[];
  sent: number;
  heardBack: number;
  /** Heard back ÷ sent, rounded; null before anything was sent. */
  heardBackPercent: number | null;
  reachedInterview: number;
  /** Needs you (E28-4): due this week first, then undated; always about now, whatever the period. */
  needsYou: NeedsYouItem[];
  /** Sent and heard back over all time, for the header, which the period doesn't scope (E28-1). */
  overall: { sent: number; heardBack: number };
  /** The period's applications by the week they were started and sent, oldest first. */
  weeks: WeekActivity[];
  /** hunt: which sources, hands and ways of sending lead somewhere, over the period's sent applications. */
  working: Working;
};

/** A Sent or Screening application quiet for this many days deserves a follow-up, unless the settings say otherwise (E9-9). */
export const DEFAULT_QUIET_DAYS = 7;
/** The choices for that threshold. */
export const QUIET_DAYS_CHOICES = [3, 5, 7, 10, 14, 21, 30] as const;

export type DashboardOptions = {
  period?: DashboardPeriod;
  /** Days without news before Needs you suggests a follow-up. */
  quietDays?: number;
  /** Per application, replies from Gmail waiting for an answer (E15-3). */
  replies?: ReadonlyMap<string, { count: number; summary: string }>;
  /** The user's time zone, for interview dates; the server's when not given. */
  timeZone?: string;
};

const DAY_MS = 86_400_000;
const rank = (stage: FunnelStage | null) => (stage === null ? -1 : FUNNEL_STAGES.indexOf(stage));

/** A closed status says how it ended; an open one archived means it was let go (decided 16 October 2026). */
function outcome({ status, archived }: DashboardApplication): FunnelOutcome {
  if (status === ApplicationStatus.REJECTED) return "rejected";
  if (status === ApplicationStatus.DECLINED) return "declined";
  return archived ? "archived" : "open";
}

/**
 * Counts and Needs you (decided 28 September 2026): archived
 * applications count in the funnel and the status breakdown, but never
 * need you. With a period (E9-8, decided 29 September 2026), the funnel
 * and the breakdown count the applications created in it.
 */
export function dashboardFigures(
  all: readonly DashboardApplication[],
  now = new Date(),
  { period = "all", quietDays = DEFAULT_QUIET_DAYS, timeZone, replies }: DashboardOptions = {},
): DashboardFigures {
  const days = DASHBOARD_PERIODS.find((entry) => entry.value === period)?.days ?? null;
  const since = days === null ? null : now.getTime() - days * DAY_MS;
  const applications = since === null ? all : all.filter((application) => application.createdAt.getTime() >= since);

  const byStatus = Object.fromEntries(STATUSES.map(({ value }) => [value, 0])) as Record<ApplicationStatus, number>;
  for (const application of applications) byStatus[application.status] += 1;

  const reached = (stage: FunnelStage) => applications.filter((application) => rank(application.furthestStage) >= rank(stage)).length;
  const funnel = FUNNEL_STAGES.map((stage, index): FunnelStep => {
    const count = reached(stage);
    const previous = index > 0 ? reached(FUNNEL_STAGES[index - 1]) : 0;
    const stopped = Object.fromEntries(FUNNEL_OUTCOMES.map((key) => [key, 0])) as Record<FunnelOutcome, number>;
    if (index < FUNNEL_STAGES.length - 1) {
      for (const application of applications) if (application.furthestStage === stage) stopped[outcome(application)] += 1;
    }
    return { stage, count, conversion: index > 0 && previous > 0 ? Math.round((count / previous) * 100) : null, stopped };
  });
  const sent = reached(FunnelStage.SENT);
  const heardBack = reached(FunnelStage.SCREENING);

  return {
    total: all.length,
    byStatus,
    funnel,
    sent,
    heardBack,
    heardBackPercent: sent > 0 ? Math.round((heardBack / sent) * 100) : null,
    reachedInterview: reached(FunnelStage.INTERVIEW),
    needsYou: needsYou(all.filter((application) => !application.archived), now, { quietDays, timeZone, replies }),
    overall: {
      sent: all.filter((application) => rank(application.furthestStage) >= rank(FunnelStage.SENT)).length,
      heardBack: all.filter((application) => rank(application.furthestStage) >= rank(FunnelStage.SCREENING)).length,
    },
    weeks: weeklyActivity(applications, now, since, timeZone),
    working: whatsWorking(applications),
  };
}

export const HAND_SOURCE = "Added by hand";
const WAY_LABELS: Record<SentVia, string> = { GMAIL: "With Gmail", EMAIL: "By email", PORTAL: "On their site or a job portal", OTHER: "Another way" };

/**
 * "What's working" (hunt): every sent application counted by where its job
 * was found, by who started it and by how it went out, each with how many
 * heard back and reached an interview, as the funnel counts them (by the
 * furthest stage reached). The most sent first.
 */
function whatsWorking(applications: readonly DashboardApplication[]): Working {
  const sent = applications.filter((application) => rank(application.furthestStage) >= rank(FunnelStage.SENT));
  const group = (label: (application: DashboardApplication) => string): WorkingRow[] => {
    const rows = new Map<string, WorkingRow>();
    for (const application of sent) {
      const key = label(application);
      const row = rows.get(key) ?? { label: key, sent: 0, heardBack: 0, interviews: 0 };
      row.sent += 1;
      if (rank(application.furthestStage) >= rank(FunnelStage.SCREENING)) row.heardBack += 1;
      if (rank(application.furthestStage) >= rank(FunnelStage.INTERVIEW)) row.interviews += 1;
      rows.set(key, row);
    }
    return [...rows.values()].sort((a, b) => b.sent - a.sent || a.label.localeCompare(b.label));
  };
  return {
    bySource: group((application) => application.source?.trim() || HAND_SOURCE),
    byOrigin: group((application) => (application.byAgent ? "Prepared by the job agent" : "Started by you")),
    byWay: group((application) => (application.sentVia ? WAY_LABELS[application.sentVia] : "Not said")),
  };
}

/** The calendar day a moment falls on in `timeZone` (the server's when not given), as UTC midnight in milliseconds. */
function dayIn(moment: Date, timeZone: string | undefined): number {
  return Date.parse(`${dayOf(moment, timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone)}T00:00:00Z`);
}

/** The Monday of a calendar day's week, as UTC midnight in milliseconds. */
const mondayOf = (day: number) => day - ((new Date(day).getUTCDay() + 6) % 7) * DAY_MS;

/**
 * The period's applications (the same ones the funnel counts) by the week
 * they were created and the week they were sent, from the week the period
 * starts (or the first application's, for all time) to this one, at most a
 * year. Weeks run Monday to Sunday in the user's time zone.
 */
function weeklyActivity(applications: readonly DashboardApplication[], now: Date, since: number | null, timeZone?: string): WeekActivity[] {
  if (applications.length === 0) return [];
  const first = since ?? Math.min(...applications.map((application) => application.createdAt.getTime()));
  const today = dayIn(now, timeZone);
  // Mid-year, so the year compared with is this one in every time zone.
  const thisYear = new Date(Date.UTC(new Date(today).getUTCFullYear(), 6, 1));
  const weeks: WeekActivity[] = [];
  for (let start = mondayOf(dayIn(new Date(first), timeZone)); start <= today; start += 7 * DAY_MS) {
    weeks.push({ start: new Date(start), label: formatShortCalendarDate(new Date(start), thisYear), created: 0, sent: 0 });
  }
  const recent = weeks.slice(-MAX_WEEKS);
  const indexOf = (date: Date) => {
    const day = dayIn(date, timeZone);
    return recent.findIndex((week, index) => day >= week.start.getTime() && (index === recent.length - 1 || day < recent[index + 1].start.getTime()));
  };
  for (const application of applications) {
    const created = indexOf(application.createdAt);
    if (created >= 0) recent[created].created += 1;
    const sent = application.sentAt ? indexOf(application.sentAt) : -1;
    if (sent >= 0) recent[sent].sent += 1;
  }
  return recent;
}

/** Days since an application last changed, or was sent: the same count as its flag's "Quiet for" (E27-2). */
const silence = (application: DashboardApplication, now: Date) => daysQuiet(application, now);

/**
 * Sent or in Screening with no news for `quietDays` or more, the longest
 * silence first: the dashboard's follow-up suggestions, and the "A follow-up
 * is due" notification (E26-7).
 */
export function quietApplications(applications: readonly DashboardApplication[], now: Date, quietDays: number): { application: DashboardApplication; days: number }[] {
  return applications
    .filter((application) => (application.status === ApplicationStatus.SENT || application.status === ApplicationStatus.SCREENING) && silence(application, now) >= quietDays)
    .map((application) => ({ application, days: silence(application, now) }))
    .sort((a, b) => b.days - a.days);
}

/** Undated items, in this order after the dated ones. */
const UNDATED_ORDER: ApplicationStatus[] = [ApplicationStatus.OFFER, ApplicationStatus.INTERVIEW, ApplicationStatus.DRAFT];

/**
 * "Needs you" (E28-4, decided 16 November 2026): first what's due this week
 * or overdue, soonest first, with replies waiting at the very top; then what
 * still needs the user but has no date. One item per application. What's
 * due when, and whether it's this week, comes from the application's flag
 * (E27-2), as on the board; things due later than a week wait until they're
 * close.
 */
function needsYou(
  applications: readonly DashboardApplication[],
  now: Date,
  { quietDays, timeZone, replies }: { quietDays: number; timeZone?: string; replies?: DashboardOptions["replies"] },
): NeedsYouItem[] {
  const dated: { at: number; item: NeedsYouItem }[] = [];
  const undated: { updated: number; item: NeedsYouItem }[] = [];

  for (const application of applications) {
    const { id, company, role, status } = application;
    const base = { id, company, role, status };
    const waiting = replies?.get(id);
    const flag = applicationFlag({ ...application, waitingReplies: waiting?.count ?? 0 }, { now, quietDays, timeZone });
    const due = (item: Omit<NeedsYouItem, keyof typeof base | "soon" | "due">, text: string | null = flag ? flagInLine(flag.text) : null) =>
      dated.push({ at: flag?.due?.getTime() ?? -Infinity, item: { ...base, ...item, due: text, soon: true } });
    const later = (item: Omit<NeedsYouItem, keyof typeof base | "soon" | "due">) =>
      undated.push({ updated: application.updatedAt.getTime(), item: { ...base, ...item, due: null, soon: false } });

    if (flag?.kind === "reply" && waiting) {
      // A reply waiting for an answer comes first, in place of the application's other item (E15-3).
      const reason = waiting.count === 1 ? `A reply is waiting: ${waiting.summary}` : `${waiting.count} replies are waiting. ${waiting.summary}`;
      due({ reason, action: "Answer", tab: "conversation" }, null);
      continue;
    }
    // hunt: an app says it was sent. Only the user can say so, and until they answer nothing else about it is right.
    if (application.sentSuggested && application.sentAt === null) {
      dated.push({ at: -Infinity, item: { ...base, reason: "An app connected to hunt says you sent this. Did you?", action: "Confirm", due: null, soon: true } });
      continue;
    }
    // Due later than a week: not yet.
    if (flag && !flag.soon) continue;

    if (status === ApplicationStatus.OFFER) {
      if (flag?.kind === "decide-by") due({ reason: "An offer is waiting on your decision.", action: "Review offer" });
      else later({ reason: "An offer is waiting on your decision.", action: "Review offer" });
    } else if (status === ApplicationStatus.DRAFT) {
      if (flag?.kind === "apply-by") due({ reason: "Still a draft.", action: "Finish draft" });
      else later({ reason: "Still a draft. Ready when you are.", action: "Finish draft" });
    } else if (flag?.kind === "quiet") {
      const reason =
        status === ApplicationStatus.SENT && application.sentAt ? `Sent ${formatDay(application.sentAt, timeZone, now)}, no reply.` : "No news since it moved to screening.";
      due({ reason, action: "Follow up" });
    } else if (status === ApplicationStatus.INTERVIEW) {
      const at = application.nextInterviewAt;
      if (!at) later({ reason: "You're interviewing. Add the next interview's date.", action: "Add the date" });
      else if (at.getTime() < now.getTime()) {
        const when = daysBetween(at, now, timeZone) === 0 ? "earlier today" : `on ${formatDay(at, timeZone, now)}`;
        due({ reason: `Your interview was ${when}. How did it go?`, action: "Update" }, null);
      } else due({ reason: "Interview.", action: "Prepare" });
    }
  }

  return [
    ...dated.sort((a, b) => a.at - b.at).map((entry) => entry.item),
    ...undated.sort((a, b) => UNDATED_ORDER.indexOf(a.item.status) - UNDATED_ORDER.indexOf(b.item.status) || b.updated - a.updated).map((entry) => entry.item),
  ];
}
