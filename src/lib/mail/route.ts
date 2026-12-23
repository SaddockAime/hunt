import "server-only";

import { randomBytes } from "node:crypto";

import { googleConnection } from "@/lib/google/account";
import { sendMail } from "@/lib/google/gmail";
import { domainOf, type OutgoingMail } from "@/lib/google/mime";

import { loadMailAccount, mailSecret } from "./account";
import { MailError } from "./errors";
import { IMAP_ID, imapThread, isGmailThread, MAIL_THREAD, MICROSOFT_ID } from "./incoming";
import { sendMicrosoft } from "./microsoft";
import { sendSmtp } from "./smtp";

// hunt: which mailbox hunt sends from when the user presses Send: Gmail when
// it's connected and may send, otherwise the mailbox in Settings → Mailbox,
// otherwise Gmail anyway, whose refusal says what to fix.
// Each send is the user's own click, or autopilot's for an application the user
// let it send (src/lib/autopilot); nothing here decides to send on its own.

export type SendingRoute = { kind: "gmail" | "imap" | "microsoft"; address: string };

export async function sendingRoute(): Promise<SendingRoute | null> {
  const google = await googleConnection();
  if (google.status === "connected" && google.canSend && !google.signInProblem) return { kind: "gmail", address: google.email };
  const mailbox = await loadMailAccount();
  if (mailbox) return { kind: mailbox.kind === "MICROSOFT" ? "microsoft" : "imap", address: mailbox.email };
  // Gmail that can't send right now still says why, and how to fix it.
  if (google.status === "connected") return { kind: "gmail", address: google.email };
  return null;
}

/** The route, or a message saying how to set one up. */
export async function requireSendingRoute(): Promise<SendingRoute> {
  const route = await sendingRoute();
  if (!route) throw new MailError("Connect Gmail (Settings → Google) or your mailbox (Settings → Mailbox) to send from hunt.");
  return route;
}

/** A Message-ID of hunt's own, on the sender's domain. */
const newMessageId = (address: string) => `<hunt-${randomBytes(12).toString("hex")}@${domainOf(address) || "hunt.invalid"}>`;

/**
 * Sends `mail` the route's way, in `threadId` when it's answering one, and
 * returns the id and thread to keep it under. Mail sent by SMTP or Microsoft
 * starts a thread of its own Message-ID, which the employer's reply refers to.
 */
export async function deliver(route: SendingRoute, mail: OutgoingMail, { threadId }: { threadId?: string } = {}): Promise<{ id: string; threadId: string }> {
  if (route.kind === "gmail") return sendMail(mail, { threadId: threadId && isGmailThread(threadId) ? threadId : undefined });

  const messageId = newMessageId(route.address);
  const inThread = threadId && threadId.startsWith(MAIL_THREAD) ? threadId : undefined;
  // The thread's first message leads References, so replies to this one stay in the thread.
  const root = inThread?.slice(MAIL_THREAD.length);
  const outgoing: OutgoingMail = { ...mail, messageId, references: mail.references ?? (root && root !== mail.inReplyTo ? root : undefined) };
  const account = await loadMailAccount();
  if (!account) throw new MailError("Connect your mailbox in Settings → Mailbox first.");
  // A failure goes to whoever pressed Send, and isn't kept as the inbox check's problem.
  if (route.kind === "microsoft") await sendMicrosoft(outgoing);
  else await sendSmtp({ smtpHost: account.smtpHost, smtpPort: account.smtpPort, username: account.username, password: mailSecret(account) }, outgoing);
  return { id: `${route.kind === "microsoft" ? MICROSOFT_ID : IMAP_ID}${messageId}`, threadId: inThread ?? imapThread({ messageId }) };
}
