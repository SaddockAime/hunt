import "server-only";

import { z } from "zod";

import type { Prisma } from "@/generated/prisma/client";
import { ReplyKind, SentVia } from "@/generated/prisma/enums";
import type { RecordLine } from "@/lib/activity";
import { prisma } from "@/lib/prisma";

// hunt: the record of an application (ApplicationEvent): what the user did or
// confirmed themselves, each with its date, and what they logged by hand: a
// reply, or a follow-up they sent themselves. "Sent" is the user's word: this
// is where that word is kept.

type Db = Prisma.TransactionClient | typeof prisma;

const EVENT_KINDS = ["APPROVED", "SENT_CONFIRMED", "SAFETY_ACKNOWLEDGED", "REPLY_LOGGED", "FOLLOW_UP_SENT"] as const;
export type EventKind = (typeof EVENT_KINDS)[number];

const details = {
  /** Approved: nothing more to say. */
  APPROVED: z.object({}).nullable().catch(null),
  /** How it went out, when the user said. */
  SENT_CONFIRMED: z.object({ via: z.enum(SentVia).nullable().catch(null) }).catch({ via: null }),
  SAFETY_ACKNOWLEDGED: z.object({}).nullable().catch(null),
  /** A reply the user logged by hand: what it was, its text when they pasted it, and the AI's line on it when it read it. */
  REPLY_LOGGED: z
    .object({ kind: z.enum(ReplyKind).catch(ReplyKind.OTHER), text: z.string().catch(""), summary: z.string().catch("") })
    .catch({ kind: ReplyKind.OTHER, text: "", summary: "" }),
  /** The user followed up themselves, outside hunt. */
  FOLLOW_UP_SENT: z.object({}).nullable().catch(null),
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
export function recordLines(record: readonly ApplicationRecord[]): RecordLine[] {
  const sentAt = new Set(record.filter((row) => row.kind === "SENT_CONFIRMED").map((row) => row.at.getTime()));
  return record.flatMap((row): RecordLine[] => {
    if (row.kind === "SENT_CONFIRMED") return [{ id: row.id, kind: row.kind, at: row.at, ...eventDetail("SENT_CONFIRMED", row.detail) }];
    if (row.kind === "APPROVED") return sentAt.has(row.at.getTime()) ? [] : [{ id: row.id, kind: row.kind, at: row.at }];
    if (row.kind === "REPLY_LOGGED") {
      const { kind, text, summary } = eventDetail("REPLY_LOGGED", row.detail);
      return [{ id: row.id, kind: row.kind, at: row.at, reply: kind, text, summary }];
    }
    return [{ id: row.id, kind: row.kind, at: row.at }];
  });
}
