/** Why talking to Google failed; the message is written for the user. */
export type GoogleProblem = "not-configured" | "not-connected" | "revoked" | "rejected" | "scope" | "unavailable" | "quota" | "redirect";

/** A failure talking to Google, with a message that never contains a token. */
export class GoogleError extends Error {
  override name = "GoogleError";
  constructor(
    readonly problem: GoogleProblem,
    message: string,
    /** For the server log only. */
    readonly detail?: string,
    /** Google's HTTP status, when it answered with an error. */
    readonly status?: number,
    /** How long Google asked to wait before trying again (Retry-After), when it said. */
    readonly retryAfterMs?: number,
    /** `transient`: nothing was wrong with the request, the connection or the other side was, so asking again can work. `maybeSent`: a call that changes something (a send) may have gone through before this failure. */
    readonly flags: { transient?: boolean; maybeSent?: boolean } = {},
  ) {
    super(message);
  }
}

/** One line for the server log: what kind, the status and the detail, never the message's tokens (there are none) or anything typed. */
export const logLine = (error: GoogleError) => `${error.problem}${error.status ? ` ${error.status}` : ""}${error.detail ? `: ${error.detail}` : ""}`;

/** What the settings screen says after a sign-in that failed, by what failed (see CALLBACK_MESSAGES). */
export const callbackOutcome = (error: GoogleError): "rejected" | "redirect" | "unavailable" | "failed" =>
  error.problem === "rejected" ? "rejected" : error.problem === "redirect" ? "redirect" : error.problem === "unavailable" ? "unavailable" : "failed";

/** Whether a failure is one that passes: Google asked for a pause, or had a problem of its own. Worth trying again. */
export const isPassing = (error: unknown) => error instanceof GoogleError && (error.problem === "quota" || (error.status ?? 0) >= 500 || error.flags.transient === true);

/** Whether a failure means the thing is gone: deleted, or never there. */
export const isGone = (error: unknown) => error instanceof GoogleError && (error.status === 404 || error.status === 410);
