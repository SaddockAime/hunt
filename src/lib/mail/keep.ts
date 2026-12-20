import "server-only";

import { DocumentKind, EmailDirection } from "@/generated/prisma/enums";
import { isAiConfigured } from "@/lib/ai/config";
import { AiError, failsEveryCall, FAILURES_IN_A_ROW } from "@/lib/ai/errors";
import { unitsSchema } from "@/lib/application-data";
import { emailParts } from "@/lib/application-email";
import { matchMail, type MatchableApplication } from "@/lib/google/matching";
import { parseAddress, stripQuoted } from "@/lib/google/mime";
import { logServerError, logServerWarning } from "@/lib/log";
import { prisma } from "@/lib/prisma";

import type { IncomingMail } from "./incoming";
import { TRACKED } from "@/lib/tracked-only";

// hunt: what the inbox check does with new mail, whichever mailbox it came
// from (Gmail, IMAP or Microsoft): match it to applications, keep what's
// about one, and have the AI read the replies. Moved here from
// google/sync.ts (E15-3) unchanged, so every mailbox behaves the same.

/** Mail is kept up to this length. */
const MAX_BODY = 20_000;

async function matchables(): Promise<MatchableApplication[]> {
  // Agent drafts waiting for review were never sent: no reply can be about them (#195).
  const applications = await prisma.application.findMany({
    where: { ...TRACKED, archivedAt: null, awaitingReview: false },
    select: {
      id: true,
      company: true,
      status: true,
      postingText: true,
      updatedAt: true,
      documents: { where: { kind: DocumentKind.EMAIL }, select: { units: true } },
    },
  });
  return applications.map(({ documents, ...application }) => {
    const units = unitsSchema.safeParse(documents[0]?.units);
    return { ...application, emailTo: units.success ? emailParts(units.data).to : "" };
  });
}

async function knownThreads(): Promise<Map<string, string>> {
  const [linked, sent] = await Promise.all([
    prisma.emailMessage.findMany({ where: { applicationId: { not: null } }, select: { threadId: true, applicationId: true }, distinct: ["threadId"] }),
    prisma.application.findMany({ where: { emailThreadId: { not: null } }, select: { id: true, emailThreadId: true } }),
  ]);
  // Mail already linked comes last, so a thread moved to another
  // application by hand (public #134) stays there, even the one it was sent from.
  return new Map([
    ...sent.map((entry) => [entry.emailThreadId!, entry.id] as const),
    ...linked.map((entry) => [entry.threadId, entry.applicationId!] as const),
  ]);
}

export type ReadReply = (emailId: string, signal: AbortSignal | undefined, options: { tentative: boolean }) => Promise<void>;

/**
 * Keeps the mails worth keeping and has the AI read the replies with `read`.
 * Returns how many were kept and read, and the ids of the kept replies, for
 * "A reply arrived".
 */
export async function keepMails(
  input: readonly IncomingMail[],
  { scope, signal, read }: { scope: "known" | "all"; signal?: AbortSignal; read: ReadReply },
): Promise<{ kept: number; read: number; replies: string[]; readProblem: string | null }> {
  const result = { kept: 0, read: 0, replies: [] as string[], readProblem: null as string | null };
  if (input.length === 0) return result;
  const [applications, threads, aiReady] = await Promise.all([matchables(), knownThreads(), isAiConfigured()]);
  // Oldest first, so a thread's first mail links it for the ones after.
  const mails = [...input].sort((a, b) => a.date.getTime() - b.date.getTime());
  const kept: { id: string; tentative: boolean }[] = [];

  // Threads linked by the company's domain or name, not by a thread Dossier
  // wrote in: the AI checks that their mail is about the application (public issue 65).
  const tentative = new Set<string>();
  for (const mail of mails) {
    if (mail.noise) continue;
    const from = parseAddress(mail.from);
    const match = matchMail({ threadId: mail.threadId, fromName: from.name, fromAddress: from.address, subject: mail.subject }, applications, threads);
    // Your own mail only counts in a thread Dossier knows; other mail by the setting.
    if (!match && (mail.outgoing || scope === "known" || !mail.inInbox)) continue;
    if (mail.outgoing && match?.by !== "thread") continue;
    if (match && match.by !== "thread") tentative.add(mail.threadId);

    const created = await prisma.emailMessage.upsert({
      where: { gmailId: mail.id },
      create: {
        gmailId: mail.id,
        threadId: mail.threadId,
        applicationId: match?.applicationId ?? null,
        direction: mail.outgoing ? EmailDirection.OUTGOING : EmailDirection.INCOMING,
        fromName: from.name,
        fromAddress: from.address,
        toAddress: mail.to,
        subject: mail.subject,
        messageId: mail.messageId,
        body: stripQuoted(mail.text).slice(0, MAX_BODY),
        sentAt: mail.date,
        // Your own messages need no answer.
        handledAt: mail.outgoing ? mail.date : null,
      },
      update: {},
    });
    if (match) threads.set(mail.threadId, match.applicationId);
    result.kept++;
    if (!mail.outgoing) kept.push({ id: created.id, tentative: Boolean(match) && tentative.has(mail.threadId) });
  }

  if (aiReady) {
    let failed = 0;
    let inARow = 0;
    for (const { id, tentative: unsure } of kept) {
      if (signal?.aborted) break;
      try {
        await read(id, signal, { tentative: unsure });
        result.read++;
        inARow = 0;
      } catch (error) {
        // Left unread; "Read again" in the inbox tries once more.
        failed++;
        inARow++;
        if (error instanceof AiError) {
          result.readProblem = error.message;
          logServerWarning("reading a reply", `${error.kind}${error.detail ? ` ${error.detail}` : ""}`);
        } else {
          logServerError("reading a reply", error);
        }
        // A refused key or no credit fails every one of them the same way; so do several in a row. The rest wait for "Read again".
        if (failsEveryCall(error) || inARow >= FAILURES_IN_A_ROW) {
          logServerWarning("reading a reply", `stopped after ${failed} failed; ${kept.length - result.read - failed} left unread`);
          break;
        }
      }
    }
  }
  result.replies = kept.map((entry) => entry.id);
  return result;
}
