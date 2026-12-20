import "server-only";

import { DocumentKind, EmailDirection, type ApplicationStatus, type FunnelStage } from "@/generated/prisma/enums";
import { matchSchema, matchScore } from "@/lib/application-data";
import { applyHow, type ApplyHow } from "@/lib/apply-way";
import { applicationFlag, CLOSE_AFTER_DAYS, daysQuiet, latestContact, SENT_WAY, type ApplicationFlag } from "@/lib/application-flag";
import { worthSuggesting } from "@/lib/google/matching";
import { sortRows, updatedAgo, type Sort } from "@/lib/applications-list";
import { formatCalendarDate, formatDateTime, formatShortDay } from "@/lib/dates";
import { prisma } from "@/lib/prisma";
import { TRACKED } from "@/lib/tracked-only";

/** An application as the board and the list show it (E9-2, E9-3, E29). */
export type ApplicationRow = {
  id: string;
  company: string;
  /** The role, or the title when there's no role. */
  role: string;
  location: string;
  mode: string;
  status: ApplicationStatus;
  /** How far it got (DSH-3), for the lanes' conversions. */
  furthestStage: FunnelStage | null;
  archived: boolean;
  /** "Apply by", e.g. "3 Oct 2026". */
  deadline: string | null;
  /** Requirements covered, out of all (U1), or null when not matched. */
  match: { hit: number; total: number } | null;
  /** When it was sent, e.g. "18 Aug", in the user's time zone; null while never sent. */
  sent: string | null;
  /** How, e.g. "With Gmail"; empty when not said (E29-7). */
  sentWay: string;
  /** hunt: when the user approved it, e.g. "18 Aug": a job agent draft on its Approve, their own when they sent it; null until then. */
  approved: string | null;
  /** Days without news, while Sent or in Screening (E29-7). */
  quietDays: number | null;
  /** Which tailored documents it has. */
  docs: { resume: boolean; letter: boolean };
  /** hunt: how a draft's posting asks for applications (apply-way.ts), so its button opens where that is done; null for what isn't a draft. */
  applyWay?: "EMAIL" | "SITE" | "UNKNOWN" | null;
  /** The employer's latest mail: when, and from whom. */
  lastReply: { on: string; from: string } | null;
  /** Replies waiting for an answer (E15-3). */
  waiting: number;
  /** The next interview, "Thu 19 Nov, 14:00", while in Interview. */
  nextInterview: string | null;
  /** Which round that is, once rounds are kept (E30-6). */
  round: number | null;
  /** The posted salary, until an offer's is kept (E30-7). */
  salary: string;
  /** What it needs next (E27-2), as cards and rows show it. */
  flag: ApplicationFlag | null;
  /**
   * What hunt offers to do about it with one click: move it where the employer's latest mail points (read by the AI; it's only a suggestion), or close it after
   * a long silence. Never done without the click.
   */
  suggestion?: { kind: "mail"; status: ApplicationStatus; emailId: string } | { kind: "quiet"; days: number } | null;
  /** "Today", "3 days ago"… */
  updated: string;
  /** For the board, which shows the latest update first among cards without a place. */
  updatedAt: number;
  /** Its place in its board column; null until reordered (public issue 60). */
  boardSort: number | null;
};

export type RowOptions = {
  /** The user's time zone, for dates; the server's when not given. */
  timeZone?: string;
  /** Days without news before a follow-up is due (E9-9); 7 unless set. */
  quietDays?: number;
  /** Replies waiting per application (E15-3). */
  replies?: ReadonlyMap<string, { count: number }>;
  now?: Date;
};

/** Every application, archived ones only when asked for, sorted for the list; agent drafts once approved (#195). */
export async function loadApplicationRows({ archived, sort }: { archived: boolean; sort: Sort }, { timeZone, quietDays = 7, replies, now = new Date() }: RowOptions = {}) {
  const applications = await prisma.application.findMany({
    where: { ...TRACKED, awaitingReview: false, ...(archived ? {} : { archivedAt: null }) },
    select: {
      id: true,
      title: true,
      company: true,
      role: true,
      location: true,
      mode: true,
      salary: true,
      status: true,
      furthestStage: true,
      archivedAt: true,
      deadline: true,
      match: true,
      sentAt: true,
      sentVia: true,
      nextInterviewAt: true,
      contactedAt: true,
      offer: { select: { decideBy: true, salary: true } },
      updatedAt: true,
      boardSort: true,
      documents: { select: { kind: true } },
      events: { select: { at: true }, orderBy: { at: "desc" }, take: 1 },
      record: { where: { kind: "APPROVED" }, select: { at: true }, orderBy: { at: "desc" }, take: 1 },
      emails: { where: { dismissedAt: null }, select: { id: true, sentAt: true, direction: true, fromName: true, fromAddress: true, suggestedStatus: true }, orderBy: { sentAt: "desc" } },
    },
  });
  // hunt: how each draft's posting asks for applications, from its text, so the button opens where it's done. Drafts only: few, and the only ones with that button.
  const drafts = applications.filter((application) => application.status === "DRAFT").map((application) => application.id);
  const ways = new Map<string, ApplyHow["way"]>(
    drafts.length === 0
      ? []
      : (await prisma.application.findMany({ where: { id: { in: drafts } }, select: { id: true, postingText: true, postingUrl: true, applyUrl: true, applyWay: true, applyEmail: true } })).map((application) => [
          application.id,
          applyHow({ postingText: application.postingText, postingUrl: application.postingUrl, applyUrl: application.applyUrl, applyWay: application.applyWay, applyEmail: application.applyEmail }).way,
        ]),
  );
  const rows = applications.map((application) => {
    const match = matchSchema.safeParse(application.match);
    const lastIncoming = application.emails.find((email) => email.direction === EmailDirection.INCOMING);
    const waiting = replies?.get(application.id)?.count ?? 0;
    const flagFields = {
      status: application.status,
      deadline: application.deadline,
      sentAt: application.sentAt,
      lastStatusChange: application.events[0]?.at ?? null,
      updatedAt: application.updatedAt,
      nextInterviewAt: application.nextInterviewAt,
      lastContactAt: latestContact(application.emails[0]?.sentAt, application.contactedAt),
      waitingReplies: waiting,
      decideBy: application.offer?.decideBy ?? null,
    };
    const quiet = application.status === "SENT" || application.status === "SCREENING";
    const quietFor = quiet ? daysQuiet(flagFields, now) : null;
    const mail = application.emails.find((email) => email.direction === EmailDirection.INCOMING && email.suggestedStatus && worthSuggesting(application.status, email.suggestedStatus));
    const suggestion: ApplicationRow["suggestion"] =
      application.archivedAt !== null ? null : mail?.suggestedStatus ? { kind: "mail", status: mail.suggestedStatus, emailId: mail.id } : quietFor !== null && quietFor >= CLOSE_AFTER_DAYS ? { kind: "quiet", days: quietFor } : null;
    return {
      id: application.id,
      company: application.company.trim(),
      role: application.role.trim() || application.title.trim() || "Untitled application",
      location: application.location.trim(),
      mode: application.mode.trim(),
      status: application.status,
      furthestStage: application.furthestStage,
      archived: application.archivedAt !== null,
      deadline: application.deadline ? formatCalendarDate(application.deadline) : null,
      match: match.success && match.data.items.length > 0 ? matchScore(match.data) : null,
      sentAt: application.sentAt,
      sentWay: application.sentVia ? SENT_WAY[application.sentVia] : "",
      approved: application.record[0] ? formatShortDay(application.record[0].at, timeZone, now) : null,
      quietDays: quietFor,
      suggestion,
      docs: {
        resume: application.documents.some((document) => document.kind === DocumentKind.RESUME),
        letter: application.documents.some((document) => document.kind === DocumentKind.COVER_LETTER),
      },
      applyWay: ways.get(application.id) ?? null,
      lastReply: lastIncoming ? { on: formatShortDay(lastIncoming.sentAt, timeZone, now), from: lastIncoming.fromName.trim() || lastIncoming.fromAddress } : null,
      waiting,
      nextInterview: application.status === "INTERVIEW" && application.nextInterviewAt ? formatDateTime(application.nextInterviewAt, timeZone, now) : null,
      round: null,
      // The offer's, once there is one (E30-7), else the posted one.
      salary: application.offer?.salary.trim() || application.salary.trim(),
      flag: applicationFlag(flagFields, { now, quietDays, timeZone }),
      updatedAt: application.updatedAt,
      boardSort: application.boardSort,
    };
  });
  return sortRows(rows, sort).map(({ sentAt, updatedAt, ...row }): ApplicationRow => ({
    ...row,
    sent: sentAt ? formatShortDay(sentAt, timeZone, now) : null,
    updated: updatedAgo(updatedAt, now),
    updatedAt: updatedAt.getTime(),
  }));
}
