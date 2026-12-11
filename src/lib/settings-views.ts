import "server-only";

import { headers } from "next/headers";

import { MailAccountKind } from "@/generated/prisma/enums";
import { formatShortDate } from "@/lib/dates";
import { googleConnection } from "@/lib/google/account";
import { loadGoogleClientConfig } from "@/lib/google/oauth";
import { loadMailAccount } from "@/lib/mail/account";
import { decryptSecret, MICROSOFT_CLIENT_SECRET } from "@/lib/secrets";
import { loadSettings } from "@/lib/settings-data";

// What Settings and the setup guide (E21) both show.

/** The connection as the Google section shows it: never a token. */
export async function googleView() {
  const connection = await googleConnection();
  if (connection.status !== "connected") return connection;
  const { lastSyncAt, ...rest } = connection;
  return { ...rest, lastSync: whenRan(lastSyncAt) };
}

/** The OAuth client as the Google section shows it: the ID, never the secret. */
export async function googleClientView() {
  const { id, idState, secretState } = await loadGoogleClientConfig();
  return { id, idState, secretState };
}

/** The address this page was reached at, for the redirect URI to register. */
export async function requestOrigin(): Promise<string> {
  const requestHeaders = await headers();
  const host = requestHeaders.get("x-forwarded-host")?.split(",")[0]?.trim() || requestHeaders.get("host") || "localhost:3000";
  const protocol = requestHeaders.get("x-forwarded-proto")?.split(",")[0]?.trim() || (host.startsWith("localhost") ? "http" : "https");
  return `${protocol}://${host}`;
}

/** "today at 03:00", "yesterday at 03:00" or "on 25 Sep at 03:00", in the server's time zone. */
export function whenRan(date: Date | null, now = new Date()): string | null {
  if (!date) return null;
  const time = date.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  const day = (value: Date) => new Date(value.getFullYear(), value.getMonth(), value.getDate()).getTime();
  const days = Math.round((day(now) - day(date)) / 86_400_000);
  if (days === 0) return `today at ${time}`;
  if (days === 1) return `yesterday at ${time}`;
  return `on ${formatShortDate(date, now)} at ${time}`;
}

/** hunt: the mailbox as Settings → Mailbox shows it: never its password or token. */
export async function mailboxView() {
  const account = await loadMailAccount();
  if (!account) return null;
  return {
    kind: account.kind === MailAccountKind.MICROSOFT ? ("microsoft" as const) : ("imap" as const),
    email: account.email,
    imapHost: account.imapHost,
    imapPort: account.imapPort,
    smtpHost: account.smtpHost,
    smtpPort: account.smtpPort,
    username: account.username,
    lastSync: whenRan(account.lastSyncAt),
    syncProblem: account.syncProblem,
  };
}

/** hunt: the Microsoft app registration as Settings → Mailbox shows it: the ID, and only whether a secret is there. */
export async function microsoftClientView() {
  const settings = await loadSettings();
  let secretState: "set" | "none" | "unreadable" = "none";
  if (settings.microsoftClientSecretEnc) {
    try {
      decryptSecret(MICROSOFT_CLIENT_SECRET, settings.microsoftClientSecretEnc);
      secretState = "set";
    } catch {
      secretState = "unreadable";
    }
  }
  return { id: settings.microsoftClientId ?? "", secretState };
}
