import "server-only";

import { MailAccountKind } from "@/generated/prisma/enums";
import { logServerError } from "@/lib/log";
import { prisma } from "@/lib/prisma";
import { loadSettings } from "@/lib/settings-data";

import { loadMailAccount, mailSecret, recordMailCheck } from "./account";
import { MailError } from "./errors";
import { fetchNewMail } from "./imap";
import { keepMails } from "./keep";
import { fetchMicrosoftMail } from "./microsoft";
import { emitReplies, readReply } from "./read-reply";

// hunt: the inbox check for the mailbox in Settings → Mailbox (IMAP or
// Microsoft), beside Gmail's (google/sync.ts). It reads; it never sends,
// moves or marks anything, and keeps only mail about an application, by the
// same rules as Gmail's (mail/keep.ts).

export type MailboxResult = { fetched: number; kept: number; read: number };

// The password (or token) the server refused: scheduled checks wait until it's changed, as Gmail's do
// (a check that can only fail again just fills the log). In this process only, so a restart tries once more.
const globalForRefusal = globalThis as unknown as { mailboxRefused?: string | null };

/** One check of the mailbox. A failure is kept on the account, for Settings, and cleared by the next success. */
export async function syncMailbox({ signal, notify = false }: { signal?: AbortSignal; notify?: boolean } = {}): Promise<MailboxResult> {
  const [account, settings] = await Promise.all([loadMailAccount(), loadSettings()]);
  if (!account) throw new MailError("Connect your mailbox in Settings → Mailbox first.");
  try {
    const { mails, cursor } =
      account.kind === MailAccountKind.MICROSOFT
        ? await fetchMicrosoftMail(account.email, account.cursor)
        : await fetchNewMail(
            { imapHost: account.imapHost, imapPort: account.imapPort, username: account.username, password: mailSecret(account), email: account.email },
            account.cursor,
          );
    // Mail hunt already has (a check that stopped half-way, or a mailbox connected again) isn't read twice.
    const seen = new Set(
      (await prisma.emailMessage.findMany({ where: { gmailId: { in: mails.map((mail) => mail.id) } }, select: { gmailId: true } })).map((entry) => entry.gmailId),
    );
    const fresh = mails.filter((mail) => !seen.has(mail.id));
    const result = await keepMails(fresh, { scope: settings.gmailScope, signal, read: readReply });
    globalForRefusal.mailboxRefused = null;
    // Mail that was read but whose replies couldn't be (a refused AI key, no credit) is said, so Settings isn't "fine" while replies sit unread.
    await recordMailCheck({ cursor, problem: result.readProblem ? `Mail was checked, but replies couldn't be read by the AI: ${result.readProblem}` : null });
    if (notify) await emitReplies(result.replies);
    return { fetched: fresh.length, kept: result.kept, read: result.read };
  } catch (error) {
    logServerError("mailbox check", error instanceof MailError && error.detail ? new MailError(`${error.message} (${error.detail})`) : error);
    if (error instanceof MailError && (error.problem === "revoked" || error.problem === "rejected")) globalForRefusal.mailboxRefused = account.secretEnc;
    const message = error instanceof MailError ? error.message : "The mailbox check failed. It tries again on its own.";
    await recordMailCheck({ problem: message }).catch(() => {});
    throw error;
  }
}

const globalForMailbox = globalThis as unknown as { mailboxRunning?: boolean };

/** Whether the saved password or token was refused and hasn't changed since: the scheduled check leaves it be. */
export async function mailboxRefusesSignIn(): Promise<boolean> {
  const refused = globalForRefusal.mailboxRefused;
  return Boolean(refused) && (await loadMailAccount())?.secretEnc === refused;
}

/** Runs a check unless one is running: for "Check now" (null then) and the inbox timer. */
export async function checkMailboxNow({ notify = false }: { notify?: boolean } = {}): Promise<MailboxResult | null> {
  if (globalForMailbox.mailboxRunning) return null;
  globalForMailbox.mailboxRunning = true;
  try {
    return await syncMailbox({ notify });
  } finally {
    globalForMailbox.mailboxRunning = false;
  }
}
