import "server-only";

import { networkProblem, readLimited, retryAfterMs, withRetry } from "@/lib/outbound";

import { type ErrorInfo, JobSearchError, jobSearchError, type JobSearchProblem } from "./errors";
import type { JobSource } from "./search";

// Requests to job sources (E14-1). Each source has a fixed host, so unlike
// fetching a posting (src/lib/posting-fetch.ts) there's no address to guard;
// requests are still limited in time and size.

const REQUEST_TIMEOUT_MS = 10_000;
const MAX_BYTES = 5 * 1024 * 1024;

/** A 429 that asks for a longer wait than this is a plan that's used up, not a pause. */
const PAUSE_MAX_MS = 5 * 60_000;
/** A wait this short is worth one more try for a read, instead of an error. */
const SHORT_WAIT_MS = 5_000;
/** Before the one more try of a read: a gateway error or a dropped connection often passes at once. Exported so tests needn't wait. */
export const readRetry = { delaysMs: [1_000] as readonly number[] };

/**
 * What an error answer's status means, shared with the portal engine. A 429
 * that says to wait a few minutes at most is a pause (the source is limiting
 * requests now); one that says nothing, or asks for hours, is a spent quota.
 * 502, 503 and 504 are a gateway having a moment: worth one more try. Null
 * for a status that isn't a throttle or a server failure.
 */
export function statusFailure(response: Response): { problem: JobSearchProblem; retryAfterMs?: number; transient: boolean } | null {
  const wait = retryAfterMs(response, 24 * 60 * 60_000);
  if (response.status === 429) {
    const pause = wait !== undefined && wait <= PAUSE_MAX_MS;
    return { problem: pause ? "rate-limited" : "quota", retryAfterMs: wait, transient: pause && wait <= SHORT_WAIT_MS };
  }
  if (response.status >= 500) return { problem: "unavailable", retryAfterMs: wait, transient: [502, 503, 504].includes(response.status) && (wait === undefined || wait <= SHORT_WAIT_MS) };
  return null;
}

/** A failed `fetch` as the error to throw: a timeout says so; a dropped connection is worth one more try. */
export function requestFailure(source: string, path: string, error: unknown, timedOut: boolean, info?: ErrorInfo): JobSearchError {
  const problem = networkProblem(error, { timedOut });
  const detail = `${path}: ${problem.kind === "timeout" ? "timed out" : (problem.code ?? "request failed")}`;
  return jobSearchError(problem.kind === "timeout" ? "timeout" : "unavailable", source, { detail, info, transient: problem.kind === "reset" });
}

/** Runs a read again once when it failed in a way that may pass; a write would never be. */
export function retryRead<T>(attempt: () => Promise<T>, signal?: AbortSignal): Promise<T> {
  return withRetry(attempt, { delays: readRetry.delaysMs, again: (error) => error instanceof JobSearchError && error.transient, signal });
}

/** GETs JSON from a source, turning every failure into a JobSearchError; `timeoutMs` for a source that needs longer. */
export function requestJson(
  source: JobSource,
  url: URL,
  { headers = {}, signal, timeoutMs = REQUEST_TIMEOUT_MS }: { headers?: Record<string, string>; signal?: AbortSignal; timeoutMs?: number } = {},
): Promise<unknown> {
  return retryRead(() => requestJsonOnce(source, url, headers, signal, timeoutMs), signal);
}

async function requestJsonOnce(source: JobSource, url: URL, headers: Record<string, string>, signal: AbortSignal | undefined, timeoutMs: number): Promise<unknown> {
  const timeout = AbortSignal.timeout(timeoutMs);
  let response: Response;
  try {
    response = await fetch(url, {
      headers: { accept: "application/json", ...headers },
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      cache: "no-store",
    });
  } catch (error) {
    throw requestFailure(source, url.pathname, error, timeout.aborted);
  }

  const detail = `${url.pathname}: HTTP ${response.status}`;
  if (response.status === 401 || response.status === 403) throw jobSearchError("key", source, { detail });
  const failure = statusFailure(response);
  if (failure) throw jobSearchError(failure.problem, source, { detail, retryAfterMs: failure.retryAfterMs, transient: failure.transient });
  if (!response.ok) throw jobSearchError("changed", source, { detail });

  const text = await readLimited(response, MAX_BYTES);
  if (text === null) throw jobSearchError("changed", source, { detail: `${url.pathname}: answer over ${MAX_BYTES} bytes` });
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw jobSearchError("changed", source, { detail: `${url.pathname}: not JSON` });
  }
}

export { readLimited };
