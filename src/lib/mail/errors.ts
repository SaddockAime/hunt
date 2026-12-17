import { GoogleError, type GoogleProblem } from "@/lib/google/errors";

/**
 * hunt: a failure with a mailbox other than the Gmail API, its message
 * written for the user. A GoogleError underneath, so the actions that send
 * and check mail turn either into the same kind of message.
 */
export class MailError extends GoogleError {
  override name = "MailError";
  constructor(
    message: string,
    detail?: string,
    options: { problem?: GoogleProblem; status?: number; retryAfterMs?: number; transient?: boolean; maybeSent?: boolean } = {},
  ) {
    super(options.problem ?? "unavailable", message, detail, options.status, options.retryAfterMs, { transient: options.transient, maybeSent: options.maybeSent });
  }
}
