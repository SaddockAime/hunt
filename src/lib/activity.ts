import type { ApplicationStatus, ReplyKind, SentVia } from "@/generated/prisma/enums";
import { formatShortDate } from "@/lib/dates";

// An application's notes and history (E8-9, APP-14): private notes merged
// with its status changes and when it was created, newest first. Dates are
// formatted here, on the server. hunt: with its record (ApplicationEvent):
// what the user approved and sent themselves, what an app only suggested,
// the replies and follow-ups they logged by hand; and its mail from Gmail,
// its interviews and its offer, so the whole journey is in one list.

export type ActivityEntry =
  | { kind: "note"; id: string; body: string; date: string; edited: boolean }
  | { kind: "status"; id: string; status: ApplicationStatus; date: string }
  | {
      kind: "record";
      id: string;
      text: string;
      date: string;
      /** More under the line: a logged reply's own words. */
      body?: string;
      /** Logged by hand, so it can be taken out again: its event's id. */
      removable?: string;
      /** Still to come: an interview that's planned. */
      upcoming?: boolean;
    }
  | { kind: "email"; id: string; incoming: boolean; who: string; subject: string; date: string }
  | { kind: "created"; id: "created"; date: string };

/** One line of an application's record, as the page read it (application-events.ts). */
export type RecordLine =
  | { id: string; kind: "APPROVED"; at: Date }
  | { id: string; kind: "SAFETY_ACKNOWLEDGED"; at: Date }
  | { id: string; kind: "SENT_CONFIRMED"; at: Date; via: SentVia | null; by?: "autopilot" }
  | { id: string; kind: "SENT_SUGGESTED"; at: Date }
  | { id: string; kind: "REPLY_LOGGED"; at: Date; reply: ReplyKind; text: string; summary: string }
  | { id: string; kind: "FOLLOW_UP_SENT"; at: Date }
  | { id: string; kind: "AUTOPILOT_ALLOWED"; at: Date };

/** What each kind of reply is called, wherever one is logged or shown. */
export const REPLY_LABELS: Record<ReplyKind, string> = {
  REJECTION: "A rejection",
  INTERVIEW: "An interview invitation",
  QUESTION: "A question",
  OFFER: "An offer",
  ACKNOWLEDGEMENT: "They got my application",
  OTHER: "Something else",
};

const REPLY_LINES: Record<ReplyKind, string> = {
  REJECTION: "They replied: a rejection",
  INTERVIEW: "They replied: an interview invitation",
  QUESTION: "They replied with a question",
  OFFER: "They replied: an offer",
  ACKNOWLEDGEMENT: "They replied: they got your application",
  OTHER: "They replied",
};

const SENT_HOW: Record<SentVia, string> = {
  GMAIL: "You sent it with Gmail from hunt, on your own click",
  EMAIL: "You said you sent it by email. hunt sent nothing",
  PORTAL: "You said you sent it on their site or a job portal. hunt sent nothing",
  OTHER: "You said you sent it another way. hunt sent nothing",
};

const AUTOPILOT_SENT_HOW: Record<SentVia, string> = {
  GMAIL: "Autopilot sent it with Gmail, after you approved it",
  EMAIL: "Autopilot sent it from your mailbox, after you approved it",
  PORTAL: "Autopilot sent it on their site, after you approved it",
  OTHER: "Autopilot sent it, after you approved it",
};

/** What a line of the record says. */
export function recordText(line: RecordLine): string {
  if (line.kind === "APPROVED") return "You approved it";
  if (line.kind === "SAFETY_ACKNOWLEDGED") return "You marked it as sent after the scam warning";
  if (line.kind === "SENT_SUGGESTED") return "An app connected to hunt said you sent it. Waiting for your answer";
  if (line.kind === "REPLY_LOGGED") return REPLY_LINES[line.reply];
  if (line.kind === "FOLLOW_UP_SENT") return "You followed up";
  if (line.kind === "AUTOPILOT_ALLOWED") return "You let autopilot send it";
  if (line.by === "autopilot") return AUTOPILOT_SENT_HOW[line.via ?? "OTHER"];
  return line.via ? SENT_HOW[line.via] : "You said you sent it. hunt sent nothing";
}

/** A logged reply's words under its line: the AI's sentence when it read it, else the start of what was pasted. */
const REPLY_EXCERPT = 400;
function replyBody(line: Extract<RecordLine, { kind: "REPLY_LOGGED" }>): string | undefined {
  const text = line.summary.trim() || line.text.trim();
  if (!text) return undefined;
  return text.length <= REPLY_EXCERPT ? text : `${text.slice(0, REPLY_EXCERPT - 1).trimEnd()}…`;
}

/** Saving a new note sets both times a moment apart; only a later save counts as an edit. */
const EDIT_AFTER_MS = 2000;

export function activityTimeline({
  notes,
  events,
  record = [],
  emails = [],
  interviews = [],
  offer = null,
  createdAt,
  now = new Date(),
}: {
  notes: { id: string; body: string; createdAt: Date; updatedAt: Date }[];
  events: { id: string; to: ApplicationStatus; at: Date }[];
  record?: RecordLine[];
  /** Its mail from Gmail, either way. */
  emails?: { id: string; incoming: boolean; who: string; subject: string; sentAt: Date }[];
  /** Its interview rounds that have a date. */
  interviews?: { id: string; round: number; at: Date }[];
  /** When the offer was written down, and what it pays when that's known. */
  offer?: { at: Date; salary: string } | null;
  createdAt: Date;
  now?: Date;
}): ActivityEntry[] {
  const dated: { at: Date; entry: ActivityEntry }[] = [
    ...notes.map((note) => ({
      at: note.createdAt,
      entry: {
        kind: "note" as const,
        id: note.id,
        body: note.body,
        date: formatShortDate(note.createdAt, now),
        edited: note.updatedAt.getTime() - note.createdAt.getTime() > EDIT_AFTER_MS,
      },
    })),
    ...events.map((event) => ({
      at: event.at,
      entry: { kind: "status" as const, id: event.id, status: event.to, date: formatShortDate(event.at, now) },
    })),
    ...record.map((line) => ({
      at: line.at,
      entry: {
        kind: "record" as const,
        id: line.id,
        text: recordText(line),
        date: formatShortDate(line.at, now),
        ...(line.kind === "REPLY_LOGGED" && replyBody(line) ? { body: replyBody(line) } : {}),
        ...(line.kind === "REPLY_LOGGED" || line.kind === "FOLLOW_UP_SENT" ? { removable: line.id } : {}),
      },
    })),
    ...emails.map((email) => ({
      at: email.sentAt,
      entry: { kind: "email" as const, id: email.id, incoming: email.incoming, who: email.who, subject: email.subject, date: formatShortDate(email.sentAt, now) },
    })),
    ...interviews.map((interview) => ({
      at: interview.at,
      entry: {
        kind: "record" as const,
        id: `interview:${interview.id}`,
        text: `Interview${interview.round > 1 ? `, round ${interview.round}` : ""}`,
        date: formatShortDate(interview.at, now),
        ...(interview.at.getTime() > now.getTime() ? { upcoming: true } : {}),
      },
    })),
    ...(offer ? [{ at: offer.at, entry: { kind: "record" as const, id: "offer", text: offer.salary.trim() ? `Offer written down: ${offer.salary.trim()}` : "Offer written down", date: formatShortDate(offer.at, now) } }] : []),
    { at: createdAt, entry: { kind: "created" as const, id: "created" as const, date: formatShortDate(createdAt, now) } },
  ];
  // Newest first; the creation always last, even when a status changed the same moment.
  return dated
    .sort((a, b) => (a.entry.kind === "created" ? 1 : b.entry.kind === "created" ? -1 : b.at.getTime() - a.at.getTime()))
    .map(({ entry }) => entry);
}
