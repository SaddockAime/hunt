import "server-only";

// What every call hunt makes to another server needs the same way: telling
// what a failed `fetch` actually was, reading an answer without trusting its
// size, pausing and trying again when the other side asks for it. Google,
// Microsoft and the job sources each turn the result into their own error
// with their own words; the parts that don't differ are here.

export type NetworkKind = "timeout" | "dns" | "refused" | "reset" | "tls" | "other";

export type NetworkProblem = {
  kind: NetworkKind;
  /** The Node.js error code behind it (ECONNREFUSED…), for the server log. */
  code?: string;
  /** Whether the request may have reached the other side. A timeout or a dropped connection might have; a refused one or an unknown name didn't. */
  maybeReceived: boolean;
};

const TIMEOUT = new Set(["UND_ERR_HEADERS_TIMEOUT", "UND_ERR_BODY_TIMEOUT", "UND_ERR_CONNECT_TIMEOUT", "ETIMEDOUT", "ESOCKETTIMEDOUT"]);
const DNS = new Set(["ENOTFOUND", "EAI_AGAIN", "EDNS"]);
const REFUSED = new Set(["ECONNREFUSED", "EHOSTUNREACH", "ENETUNREACH", "ENETDOWN"]);
const RESET = new Set(["ECONNRESET", "UND_ERR_SOCKET", "EPIPE", "ECONNABORTED"]);
const TLS = /^(ERR_TLS|ERR_SSL|CERT_|UNABLE_TO_|DEPTH_ZERO|SELF_SIGNED|EPROTO|HOSTNAME_MISMATCH)/;

/** The first error code in an error's chain of causes. */
function codeOf(error: unknown): string | undefined {
  let current: unknown = error;
  for (let depth = 0; depth < 5 && current instanceof Error; depth++) {
    const code = (current as { code?: unknown }).code;
    if (typeof code === "string") return code;
    current = current.cause;
  }
  return undefined;
}

/** What a failed fetch (or socket) was. `timedOut`: our own AbortSignal.timeout fired. */
export function networkProblem(error: unknown, { timedOut = false }: { timedOut?: boolean } = {}): NetworkProblem {
  const code = codeOf(error);
  const name = error instanceof Error ? error.name : "";
  if (timedOut || name === "TimeoutError" || (code && TIMEOUT.has(code))) return { kind: "timeout", code, maybeReceived: true };
  if (code && DNS.has(code)) return { kind: "dns", code, maybeReceived: false };
  if (code && REFUSED.has(code)) return { kind: "refused", code, maybeReceived: false };
  if (code && TLS.test(code)) return { kind: "tls", code, maybeReceived: false };
  if (code && RESET.has(code)) return { kind: "reset", code, maybeReceived: true };
  return { kind: "other", code, maybeReceived: true };
}

/** A failed call in words for the user: what happened to the connection to `who` ("Google"), and what to try. */
export function networkWords(problem: NetworkProblem, who: string): string {
  switch (problem.kind) {
    case "timeout":
      return `${who} took too long to answer. Try again in a moment.`;
    case "dns":
      return `Couldn't find ${who}'s server. Check the server's internet connection and DNS settings.`;
    case "refused":
      return `Couldn't connect to ${who}. Check the server's internet connection.`;
    case "tls":
      return `The secure connection to ${who} failed on its certificate. Check that this computer's date and time are right.`;
    default:
      return `The connection to ${who} dropped. Try again in a moment.`;
  }
}

/** What to log for a failed call, without the request: the kind and the error code. */
export const networkDetail = (problem: NetworkProblem): string => [problem.kind, problem.code].filter(Boolean).join(" ");

/** The Retry-After header in milliseconds, at most `capMs`; undefined without one. Seconds or an HTTP date. */
export function retryAfterMs(response: Response, capMs = 60_000, now = Date.now()): number | undefined {
  const header = response.headers.get("retry-after");
  if (header === null || header.trim() === "") return undefined;
  const seconds = Number(header);
  if (Number.isFinite(seconds) && seconds >= 0) return Math.min(seconds * 1000, capMs);
  const date = Date.parse(header);
  return Number.isNaN(date) ? undefined : Math.min(Math.max(date - now, 0), capMs);
}

/** Waits `ms`, or less when `signal` aborts. */
export const pause = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((resolve) => {
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener("abort", () => (clearTimeout(timer), resolve()), { once: true });
  });

/**
 * Runs `attempt`, and again after each of `delays` while `again(error)` says a
 * second try can help; an error's own `retryAfterMs` replaces the delay. The
 * last error is thrown.
 */
export async function withRetry<T>(
  attempt: () => Promise<T>,
  { delays, again, signal }: { delays: readonly number[]; again: (error: unknown) => boolean; signal?: AbortSignal },
): Promise<T> {
  for (let tried = 0; ; tried++) {
    try {
      return await attempt();
    } catch (error) {
      if (tried >= delays.length || signal?.aborted || !again(error)) throw error;
      await pause((error as { retryAfterMs?: number }).retryAfterMs ?? delays[tried], signal);
    }
  }
}

/** The body as text, or null when it's bigger than `limit` bytes. Read as it arrives, so a missing or false Content-Length doesn't matter. */
export async function readLimited(response: Response, limit: number): Promise<string | null> {
  if (!response.body) return "";
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString("utf8");
}

export type LimitedJson<T> = { ok: true; data: T } | { ok: false; reason: "too-big" | "not-json" };

/** The body as JSON, within `limit` bytes. */
export async function readJsonLimited<T = unknown>(response: Response, limit: number): Promise<LimitedJson<T>> {
  const text = await readLimited(response, limit);
  if (text === null) return { ok: false, reason: "too-big" };
  try {
    return { ok: true, data: JSON.parse(text) as T };
  } catch {
    return { ok: false, reason: "not-json" };
  }
}
