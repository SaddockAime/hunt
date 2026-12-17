import "server-only";

import nodemailer from "nodemailer";

import { buildMessage, parseAddress, type OutgoingMail } from "@/lib/google/mime";

import type { ImapSettings } from "./account";
import { MailError } from "./errors";
import { mailServer } from "./host-guard";
import { implicitTls } from "./presets";

// hunt: sending through the user's own mail server (SMTP), as their mail app
// would. The message is the same one Gmail gets (google/mime.ts).

const TIMEOUT_MS = 30_000;

type Connection = Pick<ImapSettings, "smtpHost" | "smtpPort" | "username" | "password">;

async function transport(settings: Connection) {
  const server = await mailServer(settings.smtpHost);
  return nodemailer.createTransport({
    host: server.host,
    port: settings.smtpPort,
    secure: implicitTls(settings.smtpPort),
    // Never a password in the clear: STARTTLS or nothing.
    requireTLS: !implicitTls(settings.smtpPort),
    tls: server.servername ? { servername: server.servername } : undefined,
    auth: { user: settings.username, pass: settings.password },
    connectionTimeout: TIMEOUT_MS,
    greetingTimeout: TIMEOUT_MS,
    socketTimeout: TIMEOUT_MS * 2,
  });
}

/** A TLS failure's words in nodemailer's messages: there's no code of its own to go by. */
const TLS_FAILURE = /certificate|self[- ]signed|ssl|tls|wrong version number|handshake/i;

/**
 * What went wrong, for the user. The server's own words go to the server's
 * log only. While `sending`, a timeout or a dropped connection after the
 * server was reached may have come after it took the message, so it says so:
 * a second Send would deliver it twice.
 */
export function smtpProblem(error: unknown, sending = false): MailError {
  const value = error as { code?: string; command?: string; responseCode?: number; response?: string; message?: string };
  const detail = [value.code, value.responseCode, value.response || value.message].filter(Boolean).join(" ");
  if (value.code === "EAUTH" || value.responseCode === 535) return new MailError("The mail server refused the user name or password for sending. Check them, and use an app password if your provider has them.", detail);
  if (value.code === "EDNS" || value.code === "ENOTFOUND") return new MailError("That SMTP server wasn't found. Check its name.", detail);
  if (value.code === "ESOCKET" && TLS_FAILURE.test(value.message ?? "")) {
    return new MailError("The secure connection to the SMTP server failed on its certificate or settings. Check the port: 465 is secure from the start, 587 upgrades with STARTTLS.", detail);
  }
  if (value.code === "ESOCKET" || value.code === "ECONNECTION" || value.code === "ETIMEDOUT") {
    // Only a connection that was already made can have carried the message; nodemailer's command says how far it got ("CONN" is still connecting).
    if (sending && value.command && value.command !== "CONN") {
      return new MailError("The connection to the SMTP server dropped, so hunt can't tell whether the message went out. Check your Sent folder before sending it again.", detail, { maybeSent: true });
    }
    return new MailError("The SMTP server didn't answer on that port. Check the server and port.", detail, { transient: true });
  }
  if (value.code === "EENVELOPE") return new MailError("The mail server wouldn't take that address. Check who it's to.", detail);
  const code = value.responseCode ?? 0;
  if (code === 552) return new MailError("The mail server says the message is too big. The attached PDFs may be larger than it allows.", detail);
  if (code >= 400 && code < 500) return new MailError("The mail server is busy or limiting messages right now. Try again in a few minutes.", detail, { transient: true });
  if (code === 550 || code === 553 || code === 554) {
    return new MailError("The mail server refused the message: the address may not exist, or the message looks like spam to it. Check who it's to.", detail);
  }
  return new MailError("Sending didn't work. The mail server refused the message; try again, or check the SMTP server and port.", detail);
}

/** Signs in to the SMTP server without sending anything, to test the settings. */
export async function testSmtp(settings: Connection): Promise<void> {
  const smtp = await transport(settings);
  try {
    await smtp.verify();
  } catch (error) {
    throw smtpProblem(error);
  } finally {
    smtp.close();
  }
}

/** Sends `mail` as it is; `from` and the recipients come from its own lines. */
export async function sendSmtp(settings: Connection, mail: OutgoingMail): Promise<void> {
  const smtp = await transport(settings);
  const recipients = mail.to.split(/[,;]/).map((entry) => parseAddress(entry.trim()).address).filter(Boolean);
  try {
    await smtp.sendMail({ envelope: { from: parseAddress(mail.from).address, to: recipients }, raw: buildMessage(mail) });
  } catch (error) {
    throw smtpProblem(error, true);
  } finally {
    smtp.close();
  }
}
