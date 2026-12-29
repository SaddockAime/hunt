import "server-only";

import nodemailer from "nodemailer";

import { env } from "@/lib/env";
import { logServerError } from "@/lib/log";

// hunt's own mail: password resets and new jobs, sent from the SMTP account
// the server is given (HUNT_SMTP_URL). Without one, nothing is sent.

export const canSendMail = (): boolean => Boolean(env.HUNT_SMTP_URL);

/** The address hunt is reached at, for links in mail and in the log. Never taken from a request, which anyone can write. */
export const publicUrl = (): string => env.DOSSIER_PUBLIC_URL ?? `http://localhost:${process.env.HUNT_PORT || process.env.PORT || "3000"}`;

/** Sends a plain-text mail; false when there's no mail account or sending failed, which is logged. */
export async function sendMail({ to, subject, text, unsubscribe }: { to: string; subject: string; text: string; unsubscribe?: string }): Promise<boolean> {
  if (!env.HUNT_SMTP_URL) return false;
  try {
    await nodemailer.createTransport(env.HUNT_SMTP_URL).sendMail({
      from: env.HUNT_MAIL_FROM,
      to,
      subject,
      text,
      ...(unsubscribe ? { headers: { "List-Unsubscribe": `<${unsubscribe}>` } } : {}),
    });
    return true;
  } catch (error) {
    logServerError("mail", error);
    return false;
  }
}
