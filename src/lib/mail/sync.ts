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
    await recordMailCheck({ cursor, problem: null });
    if (notify) await emitReplies(result.replies);
    return { fetched: fresh.length, kept: result.kept, read: result.read };
  } catch (error) {
    logServerError("mailbox check", error instanceof MailError && error.detail ? new MailError(`${error.message} (${error.detail})`) : error);
    const message = error instanceof MailError ? error.message : "The mailbox check failed. It tries again on its own.";
    await recordMailCheck({ problem: message }).catch(() => {});
    throw error;
  }
}

const globalForMailbox = globalThis as unknown as { mailboxRunning?: boolean };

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
