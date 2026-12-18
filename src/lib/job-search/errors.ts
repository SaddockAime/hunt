import { countryName } from "./countries";
import { sourceInfo } from "./sources";

// What can go wrong when searching a job source, in words people can act on
// (E14-1). A source's own error text never reaches the screen or the logs.

export type JobSearchProblem =
  /** The source isn't offered on this server (DOSSIER_JOBS_ARBEITSAGENTUR=off). */
  | "off"
  /** The Bundesagentur für Arbeit's note hasn't been accepted yet (#223). */
  | "not-accepted"
  /** No key saved for a source that needs one. */
  | "no-key"
  /** The source refused the key. */
  | "key"
  /** The plan's searches are used up. */
  | "quota"
  /** The source asked for a short pause: too many requests just now, which isn't the plan running out. */
  | "rate-limited"
  /** The source didn't answer in time. */
  | "timeout"
  /** The source doesn't list jobs in that country. */
  | "country"
  /** hunt: the site's robots.txt asks programs not to read the page or feed, so it wasn't read. */
  | "robots"
  /** The source can't be reached, or failed on its side. */
  | "unavailable"
  /** The source answered in a shape Dossier doesn't know: its API changed. */
  | "changed";

export class JobSearchError extends Error {
  override name = "JobSearchError";

  constructor(
    readonly problem: JobSearchProblem,
    message: string,
    /** For the server log: the source, the call and the status, never the search. */
    readonly detail?: string,
    /** What the source asked to wait before the next request, when it said. */
    readonly retryAfterMs?: number,
    /** Whether the same request may pass a moment later (a dropped connection, a gateway error): worth one more try for a read. */
    readonly transient = false,
  ) {
    super(message);
  }
}

/** A wait in words: "about 20 seconds", "about a minute", "about 3 minutes". */
function waitWords(ms: number | undefined): string {
  if (ms === undefined || ms <= 0) return "a minute";
  const seconds = Math.ceil(ms / 1000);
  if (seconds < 50) return `about ${seconds} ${seconds === 1 ? "second" : "seconds"}`;
  const minutes = Math.round(seconds / 60);
  return minutes <= 1 ? "about a minute" : `about ${minutes} minutes`;
}

/** How a portal is named in its errors: its name, when its quota comes back, and what its key is called ("app ID and key"). */
export type ErrorInfo = { name: string; quotaPeriod: string | null; keyWords: string };

/** The error for `problem` with `source`, worded for the screen; `info` for a portal that isn't listed (a config being tried). */
export function jobSearchError(
  problem: JobSearchProblem,
  source: string,
  { country = "", detail, info, retryAfterMs, transient }: { country?: string; detail?: string; info?: ErrorInfo; retryAfterMs?: number; transient?: boolean } = {},
) {
  const { name, quotaPeriod } = info ?? sourceInfo(source);
  const keyWords = info?.keyWords ?? (source === "ADZUNA" ? "app ID and key" : "key");
  const message = {
    off: `${name} isn't offered on this server. Choose another source in Settings → Job search.`,
    "not-accepted": `Read the note about ${name} and tick “I understand” before hunt searches it.`,
    "no-key": `Add your ${name} ${keyWords} in Settings → Job search first.`,
    key: `${name} didn't accept your key. Check it in Settings → Job search.`,
    quota: quotaPeriod
      ? `You've used up your ${name} searches for ${quotaPeriod}. Try again then, or move to a bigger plan.`
      : `${name} is limiting searches right now. Wait a minute and try again.`,
    "rate-limited": `${name} is limiting searches right now. Try again in ${waitWords(retryAfterMs)}.`,
    timeout: `${name} took too long to answer. Try again in a minute.`,
    robots: `${name} asks not to be read by programs, so hunt left it out. Try another source in Settings → Job search.`,
    country: `${name} doesn't list jobs in ${countryName(country)}. Choose another country, or another source in Settings → Job search.`,
    unavailable: `${name} isn't answering right now. Try again in a minute.`,
    changed:
      source === "ARBEITSAGENTUR"
        ? "The Arbeitsagentur's job search has changed or isn't answering. Try another source in Settings → Job search."
        : `${name} answered in a way hunt doesn't understand; its service may have changed. Try again later.`,
  }[problem];
  return new JobSearchError(problem, message, detail ? `${source}: ${detail}` : undefined, retryAfterMs, transient);
}
