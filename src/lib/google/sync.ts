import "server-only";

import { logServerError, logServerWarning } from "@/lib/log";
import { keepMails } from "@/lib/mail/keep";
import { loadMailAccount } from "@/lib/mail/account";
import { emitReplies, readReply } from "@/lib/mail/read-reply";
import { checkMailboxNow, mailboxRefusesSignIn } from "@/lib/mail/sync";
import { prisma } from "@/lib/prisma";
import { loadSettings } from "@/lib/settings-data";

import { googleConnection, loadGoogleAccount } from "./account";
import { pullInterviewEvents } from "./availability";
import { GoogleError, isPassing } from "./errors";
import { currentHistoryId, getMessage, messagesSince, searchMessages, type ReadMail } from "./gmail";
import { parseAddress } from "./mime";

// The inbox check (E15-3): new mail since the last check, matched to
// applications, kept, and read by the AI. A plain timer in this process,
// like the nightly backups, so it's only safe with a single instance.

/** The first check looks this far back. */
const FIRST_LOOK = "newer_than:21d";
/** Gmail's tabs for mail that's never about an application, and drafts, which weren't sent. */
const NOISE_LABELS = ["CATEGORY_PROMOTIONS", "CATEGORY_SOCIAL", "CATEGORY_FORUMS", "SPAM", "TRASH", "CHAT", "DRAFT"];

/** How many checks in a row a message Gmail won't give is asked for, before the history moves past it. In this process only. */
const MAX_UNREAD_CHECKS = 12;
const unreadAttempts = new Map<string, number>();

export type SyncResult = {
  fetched: number;
  kept: number;
  read: number;
  /** Messages Google wouldn't give this time; the next check tries them again (public issue 68). */
  unread: number;
};

/**
 * One check. Returns what it did; a failure is kept on the account, so
 * Settings can show it, and cleared by the next success.
 */
export async function syncInbox({ signal, notify = false }: { signal?: AbortSignal; notify?: boolean } = {}): Promise<SyncResult> {
  const [account, settings] = await Promise.all([loadGoogleAccount(), loadSettings()]);
  if (!account) throw new GoogleError("not-connected", "Connect your Google account in Settings → Google first.");
  try {
    const result = await runSync(account.historyId, account.email, settings.gmailScope, signal);
    // The scheduled check says who replied, about which application, never what they wrote (E26-6).
    if (notify) await emitReplies(result.replies);
    const { unread } = result.counts;
    const problem = [
      unread ? `${unread} ${unread === 1 ? "message" : "messages"} couldn't be read from Gmail. The next check tries again.` : "",
      result.readProblem ? `Replies couldn't be read by the AI: ${result.readProblem}` : "",
    ]
      .filter(Boolean)
      .join(" ") || null;
    await prisma.googleAccount.update({ where: { id: account.id }, data: { lastSyncAt: new Date(), syncProblem: problem, historyId: result.historyId } });
    return result.counts;
  } catch (error) {
    logServerError("inbox check", error instanceof GoogleError && error.detail ? new GoogleError(error.problem, `${error.message} (${error.detail})`) : error);
    const message = error instanceof GoogleError ? error.message : "The inbox check failed. It tries again on its own.";
    await prisma.googleAccount.updateMany({ where: { id: account.id }, data: { syncProblem: message } }).catch(() => {});
    throw error;
  }
}

async function runSync(historyId: string | null, ownAddress: string, scope: "known" | "all", signal?: AbortSignal) {
  let ids: string[];
  let next: string;
  const since = historyId ? await messagesSince(historyId, signal) : null;
  if (since) {
    ids = since.ids;
    next = since.historyId;
  } else {
    // First check, or Gmail forgot where the last one was: look back a few weeks.
    next = await currentHistoryId(signal);
    ids = await searchMessages(`${FIRST_LOOK} -in:chats -category:promotions -category:social`, { max: 200, signal });
  }

  const seen = new Set((await prisma.emailMessage.findMany({ where: { gmailId: { in: ids } }, select: { gmailId: true } })).map((entry) => entry.gmailId));
  const fresh = ids.filter((id) => !seen.has(id));
  const counts: SyncResult = { fetched: fresh.length, kept: 0, read: 0, unread: 0 };
  if (fresh.length === 0) return { historyId: next, counts, replies: [] as string[], readProblem: null as string | null };

  // Oldest first, so a thread's first mail links it for the ones after.
  const mails: ReadMail[] = [];
  const refused: string[] = [];
  for (const id of fresh) {
    try {
      const mail = await getMessage(id, signal);
      unreadAttempts.delete(id);
      if (mail) mails.push(mail);
    } catch (error) {
      // A message Google won't give right now, even asked again, doesn't stop
      // the check: the rest is read, and the history stays where it was, so
      // the message is listed again next time (public issue 68).
      if (!isPassing(error)) throw error;
      refused.push(id);
    }
  }
  // But not for ever: one that's refused check after check, while Google answers the question of what's new,
  // is let go after a few tries, or the history would never move past it.
  for (const id of refused) {
    const tries = (unreadAttempts.get(id) ?? 0) + 1;
    if (tries >= MAX_UNREAD_CHECKS) {
      unreadAttempts.delete(id);
      logServerWarning("inbox check", `gave up on a message Gmail wouldn't give after ${tries} checks`);
    } else {
      unreadAttempts.set(id, tries);
      counts.unread++;
    }
  }
  const own = ownAddress.toLowerCase();
  // hunt: matched, kept and read like any mailbox's (mail/keep.ts).
  const result = await keepMails(
    mails.map((mail) => ({
      id: mail.id,
      threadId: mail.threadId,
      from: mail.from,
      to: mail.to,
      subject: mail.subject,
      messageId: mail.messageId,
      text: mail.text,
      date: mail.date,
      outgoing: mail.labels.includes("SENT") || parseAddress(mail.from).address === own,
      inInbox: mail.labels.includes("INBOX"),
      noise: mail.labels.some((label) => NOISE_LABELS.includes(label)),
    })),
    { scope, signal, read: readReply },
  );
  counts.kept = result.kept;
  counts.read = result.read;
  // Replies about an application, for "A reply arrived" (E26-6).
  return { historyId: counts.unread ? historyId : next, counts, replies: result.replies, readProblem: result.readProblem };
}

const globalForSync = globalThis as unknown as { inboxTimer?: ReturnType<typeof setTimeout>; inboxRunning?: boolean };

/** One scheduled check: interviews changed in Google Calendar, then new mail while reading is on, then the mailbox's. */
async function scheduledCheck(): Promise<void> {
  const [connection, settings, mailbox] = await Promise.all([googleConnection(), loadSettings(), loadMailAccount()]);
  // hunt: the mailbox in Settings → Mailbox, with or without Google (mail/sync.ts), while Read replies is on. Its failure is kept on it.
  if (mailbox && settings.gmailRead && !(await mailboxRefusesSignIn())) await checkMailboxNow({ notify: true }).catch(() => {});
  if (globalForSync.inboxRunning) return;
  // Not while Google refuses the saved access: each check would only fail again (#136).
  if (connection.status !== "connected" || connection.signInProblem) return;
  globalForSync.inboxRunning = true;
  try {
    // Interviews moved or deleted in Google Calendar, whether or not mail is read.
    await pullInterviewEvents().catch((error) => logServerError("calendar check", error));
    if (connection.canRead && settings.gmailRead) await syncInbox({ notify: true });
  } finally {
    globalForSync.inboxRunning = false;
  }
}

/** Runs a check now unless one is running; for "Check now". */
export async function checkInboxNow(): Promise<SyncResult | null> {
  if (globalForSync.inboxRunning) return null;
  globalForSync.inboxRunning = true;
  try {
    return await syncInbox();
  } finally {
    globalForSync.inboxRunning = false;
  }
}

/** The first check after a start, rather than a whole interval later: the computer may have been off (#325). */
const FIRST_CHECK_AFTER_MS = 60_000;

/** Starts the inbox timer, once per process (dev reloads keep the one they have). */
export function startInboxSchedule(): void {
  if (globalForSync.inboxTimer) return;
  const schedule = async (first = false) => {
    const minutes = (await loadSettings().catch(() => null))?.gmailInterval ?? 10;
    globalForSync.inboxTimer = setTimeout(
      () => {
        void scheduledCheck()
          .catch(() => {})
          .finally(() => void schedule());
      },
      first ? FIRST_CHECK_AFTER_MS : minutes * 60_000,
    );
    globalForSync.inboxTimer.unref?.();
  };
  void schedule(true);
}
