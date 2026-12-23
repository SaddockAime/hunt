import "server-only";

import { z } from "zod";

import type { Prisma } from "@/generated/prisma/client";
import { ApplicationStatus, ReplyKind, SentVia } from "@/generated/prisma/enums";
import type { RecordLine } from "@/lib/activity";
import { prisma } from "@/lib/prisma";

// hunt: the record of an application (ApplicationEvent): what the user did or
// confirmed themselves, each with its date, what was only suggested to
// them, and what they logged by hand: a reply that came outside Gmail, a
// follow-up they sent themselves. "Sent" is the user's word, or autopilot's when the user turned it on
// and let it send (detail.by): this is where that word is kept.

type Db = Prisma.TransactionClient | typeof prisma;

const EVENT_KINDS = ["APPROVED", "SENT_CONFIRMED", "SENT_SUGGESTED", "SAFETY_ACKNOWLEDGED", "REPLY_LOGGED", "FOLLOW_UP_SENT", "AUTOPILOT_ALLOWED"] as const;
export type EventKind = (typeof EVENT_KINDS)[number];

const details = {
  /** Approved: nothing more to say. */
  APPROVED: z.object({}).nullable().catch(null),
  /** How it went out, when the user said; `by` autopilot when it sent it. */
  SENT_CONFIRMED: z.object({ via: z.enum(SentVia).nullable().catch(null), by: z.enum(["autopilot"]).optional().catch(undefined) }).catch({ via: null }),
  /** The status asked for, and by which app. */
  SENT_SUGGESTED: z.object({ status: z.enum(ApplicationStatus).catch(ApplicationStatus.SENT), by: z.string().catch("") }).catch({ status: ApplicationStatus.SENT, by: "" }),
  SAFETY_ACKNOWLEDGED: z.object({}).nullable().catch(null),
  /** A reply the user logged by hand: what it was, its text when they pasted it, and the AI's line on it when it read it. */
  REPLY_LOGGED: z
    .object({ kind: z.enum(ReplyKind).catch(ReplyKind.OTHER), text: z.string().catch(""), summary: z.string().catch("") })
    .catch({ kind: ReplyKind.OTHER, text: "", summary: "" }),
  /** The user followed up themselves, outside hunt. */
  FOLLOW_UP_SENT: z.object({}).nullable().catch(null),
  /** The user let autopilot send this draft. */
  AUTOPILOT_ALLOWED: z.object({}).nullable().catch(null),
} satisfies Record<EventKind, z.ZodType>;

export type EventDetail<K extends EventKind> = z.output<(typeof details)[K]>;

/** An event's detail as its kind keeps it; anything else in the column reads as the kind's empty detail. */
export function eventDetail<K extends EventKind>(kind: K, detail: unknown): EventDetail<K> {
  return details[kind].parse(detail ?? undefined) as EventDetail<K>;
}

const isKind = (kind: string): kind is EventKind => (EVENT_KINDS as readonly string[]).includes(kind);

/** Writes one event. */
export async function recordEvent<K extends EventKind>(db: Db, applicationId: string, kind: K, detail: z.input<(typeof details)[K]> | null = null, at = new Date()): Promise<void> {
  await db.applicationEvent.create({ data: { applicationId, kind, at, ...(detail ? { detail: detail as Prisma.InputJsonValue } : {}) } });
}

export type ApplicationRecord = { id: string; kind: EventKind; at: Date; detail: unknown };

/** An application's record, oldest first. */
export async function loadRecord(applicationId: string, db: Db = prisma): Promise<ApplicationRecord[]> {
  const rows = await db.applicationEvent.findMany({ where: { applicationId }, orderBy: [{ at: "asc" }, { id: "asc" }] });
  return rows.flatMap((row) => (isKind(row.kind) ? [{ id: row.id, kind: row.kind, at: row.at, detail: row.detail }] : []));
}

/**
 * The record as the application's timeline shows it. An approval made by
 * sending isn't a line of its own: the send says it.
 */
export function recordLines(record: readonly ApplicationRecord[], { sent }: { sent: boolean }): RecordLine[] {
  const sentAt = new Set(record.filter((row) => row.kind === "SENT_CONFIRMED").map((row) => row.at.getTime()));
  return record.flatMap((row): RecordLine[] => {
    if (row.kind === "SENT_CONFIRMED") return [{ id: row.id, kind: row.kind, at: row.at, ...eventDetail("SENT_CONFIRMED", row.detail) }];
    if (row.kind === "APPROVED") return sentAt.has(row.at.getTime()) ? [] : [{ id: row.id, kind: row.kind, at: row.at }];
    // A suggestion left behind on a sent application was answered by the send.
    if (row.kind === "SENT_SUGGESTED") return sent ? [] : [{ id: row.id, kind: row.kind, at: row.at }];
    if (row.kind === "REPLY_LOGGED") {
      const { kind, text, summary } = eventDetail("REPLY_LOGGED", row.detail);
      return [{ id: row.id, kind: row.kind, at: row.at, reply: kind, text, summary }];
    }
    return [{ id: row.id, kind: row.kind, at: row.at }];
  });
}

export type SentSuggestion = { eventId: string; applicationId: string; status: ApplicationStatus; by: string; at: Date };

const suggestionOf = (row: { id: string; applicationId: string; at: Date; detail: unknown }): SentSuggestion => ({ eventId: row.id, applicationId: row.applicationId, at: row.at, ...eventDetail("SENT_SUGGESTED", row.detail) });

/**
 * "Claude says you sent this", still waiting for the user's answer: the
 * latest one for an application that was never sent. Confirming it sends the
 * application through the status module; turning it down deletes it.
 */
export async function pendingSuggestion(applicationId: string, db: Db = prisma): Promise<SentSuggestion | null> {
  const row = await db.applicationEvent.findFirst({
    where: { applicationId, kind: "SENT_SUGGESTED", application: { sentAt: null, archivedAt: null } },
    orderBy: [{ at: "desc" }, { id: "desc" }],
  });
  return row ? suggestionOf(row) : null;
}

/** Every application with a suggestion waiting, newest first, one each. */
export async function pendingSuggestions(db: Db = prisma): Promise<SentSuggestion[]> {
  const rows = await db.applicationEvent.findMany({
    where: { kind: "SENT_SUGGESTED", application: { sentAt: null, archivedAt: null } },
    orderBy: [{ at: "desc" }, { id: "desc" }],
  });
  const seen = new Set<string>();
  return rows.flatMap((row) => (seen.has(row.applicationId) ? [] : (seen.add(row.applicationId), [suggestionOf(row)])));
}

/** Keeps what an app suggested, in place of any earlier suggestion still waiting. */
export async function suggestSent(applicationId: string, status: ApplicationStatus, by: string, now = new Date()): Promise<void> {
  await prisma.$transaction(async (tx) => {
    await tx.applicationEvent.deleteMany({ where: { applicationId, kind: "SENT_SUGGESTED" } });
    await recordEvent(tx, applicationId, "SENT_SUGGESTED", { status, by: by.slice(0, 80) }, now);
  });
}

/** Turns a suggestion down: it's gone, and nothing about the application changes. */
export async function dismissSuggestions(applicationId: string, db: Db = prisma): Promise<void> {
  await db.applicationEvent.deleteMany({ where: { applicationId, kind: "SENT_SUGGESTED" } });
}
