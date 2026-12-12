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

/** What went wrong, for the user. The server's own words go to the server's log only. */
function problem(error: unknown): MailError {
  const value = error as { code?: string; responseCode?: number; response?: string; message?: string };
  if (value.code === "EAUTH" || value.responseCode === 535) return new MailError("The mail server refused the user name or password for sending. Check them, and use an app password if your provider has them.");
  if (value.code === "EDNS" || value.code === "ENOTFOUND") return new MailError("That SMTP server wasn't found. Check its name.");
  if (value.code === "ESOCKET" || value.code === "ECONNECTION" || value.code === "ETIMEDOUT") return new MailError("The SMTP server didn't answer on that port. Check the server and port.");
  if (value.code === "EENVELOPE") return new MailError("The mail server wouldn't take that address. Check who it's to.");
  return new MailError("Sending didn't work. The mail server refused the message; try again, or check the SMTP server and port.", value.response || value.message);
}

/** Signs in to the SMTP server without sending anything, to test the settings. */
export async function testSmtp(settings: Connection): Promise<void> {
  const smtp = await transport(settings);
  try {
    await smtp.verify();
  } catch (error) {
    throw problem(error);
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
    throw problem(error);
  } finally {
    smtp.close();
  }
}
