import "server-only";

import { MailAccountKind } from "@/generated/prisma/enums";
import { prisma } from "@/lib/prisma";
import { decryptSecret, encryptSecret, MAIL_SECRET, SecretUnreadable } from "@/lib/secrets";

import { MailError } from "./errors";

// hunt: the one mailbox besides the Gmail API (MailAccount): IMAP and SMTP
// with an app password, or Microsoft through Graph. Its password or token is
// encrypted with DOSSIER_SECRET, never shown again, and never exported.

const ID = "mail";

export type ImapSettings = { email: string; imapHost: string; imapPort: number; smtpHost: string; smtpPort: number; username: string; password: string };

export function loadMailAccount() {
  return prisma.mailAccount.findUnique({ where: { id: ID } });
}

export type MailAccountRow = NonNullable<Awaited<ReturnType<typeof loadMailAccount>>>;

/** The account's password (IMAP) or refresh token (Microsoft). */
export function mailSecret(account: MailAccountRow): string {
  try {
    return decryptSecret(MAIL_SECRET, account.secretEnc);
  } catch (error) {
    if (error instanceof SecretUnreadable) throw new MailError("The saved mailbox password can't be read, probably since DOSSIER_SECRET changed. Enter it again in Settings → Mailbox.");
    throw error;
  }
}

/** Saves an IMAP and SMTP mailbox, in place of any other; the inbox check starts over. */
export async function saveImapAccount(settings: ImapSettings): Promise<void> {
  const data = {
    kind: MailAccountKind.IMAP,
    email: settings.email.trim().toLowerCase(),
    imapHost: settings.imapHost.trim(),
    imapPort: settings.imapPort,
    smtpHost: settings.smtpHost.trim(),
    smtpPort: settings.smtpPort,
    username: settings.username.trim(),
    secretEnc: encryptSecret(MAIL_SECRET, settings.password),
    scopes: "",
    cursor: null,
    lastSyncAt: null,
    syncProblem: null,
  };
  await prisma.mailAccount.upsert({ where: { id: ID }, create: { id: ID, ...data }, update: data });
}

/** Saves the Microsoft account after its sign-in. Microsoft sends a new refresh token each time. */
export async function saveMicrosoftAccount({ email, refreshToken, scopes }: { email: string; refreshToken: string; scopes: string }): Promise<void> {
  const data = { kind: MailAccountKind.MICROSOFT, email: email.trim().toLowerCase(), imapHost: "", smtpHost: "", username: "", secretEnc: encryptSecret(MAIL_SECRET, refreshToken), scopes };
  const existing = await loadMailAccount();
  // The same Microsoft account again keeps where the inbox check was; another starts over.
  const fresh = !existing || existing.kind !== MailAccountKind.MICROSOFT || existing.email !== data.email;
  await prisma.mailAccount.upsert({
    where: { id: ID },
    create: { id: ID, ...data },
    update: { ...data, ...(fresh ? { cursor: null, lastSyncAt: null } : {}), syncProblem: null },
  });
}

/** A new refresh token from Microsoft, kept in place of the old one. */
export async function updateMailSecret(secret: string): Promise<void> {
  await prisma.mailAccount.updateMany({ where: { id: ID }, data: { secretEnc: encryptSecret(MAIL_SECRET, secret) } });
}

export async function recordMailCheck(data: { cursor?: string | null; problem: string | null }): Promise<void> {
  await prisma.mailAccount.updateMany({
    where: { id: ID },
    data: { ...(data.cursor !== undefined ? { cursor: data.cursor } : {}), syncProblem: data.problem, ...(data.problem === null ? { lastSyncAt: new Date() } : {}) },
  });
}

/** "Disconnect": forgets the mailbox. Mail already in hunt stays. */
export async function removeMailAccount(): Promise<void> {
  await prisma.mailAccount.deleteMany({ where: { id: ID } });
}
