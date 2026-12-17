import { describeCallFailure } from "@/lib/call-action";
import { messages } from "@/lib/messages";

// The browser's own calls to hunt's /api routes (a PDF, an import, a job's
// progress). A Server Action says what went wrong in its result; a plain
// fetch has to be read for it, and these say it the same way everywhere.

export type ApiFailure = { ok: false; error: string; /** The HTTP status, or null when nothing answered. */ status: number | null };
export type ApiResponse = { ok: true; response: Response } | ApiFailure;
export type ApiJson<T> = { ok: true; data: T; response: Response } | ApiFailure;

/** What to say for a status the route gave no message for. */
function statusMessage(status: number): string {
  if (status === 401) return messages.signedOut;
  if (status === 413) return "That file is too big for this server to accept.";
  if (status === 403) return messages.crossOrigin;
  if (status === 429) return "Too many requests. Wait a moment and try again.";
  return messages.unexpected;
}

/**
 * `fetch` for hunt's own routes, with the ways it fails put into words: no
 * answer (offline or restarting), a session that ended, a file too big, a
 * server error. A failed answer's own `{ error }` is used when it has one.
 */
export async function apiFetch(input: string, init?: RequestInit): Promise<ApiResponse> {
  let response: Response;
  try {
    response = await fetch(input, init);
  } catch (error) {
    return { ok: false, error: describeCallFailure(error), status: null };
  }
  if (response.ok) return { ok: true, response };
  const body = (await response.json().catch(() => null)) as { error?: unknown; errorId?: unknown } | null;
  const error = typeof body?.error === "string" ? body.error : statusMessage(response.status);
  return { ok: false, error: typeof body?.errorId === "string" ? `${error} (reference ${body.errorId})` : error, status: response.status };
}

/** `apiFetch` for a route that answers JSON; an answer that isn't is "unexpected", not "offline". */
export async function apiJson<T>(input: string, init?: RequestInit): Promise<ApiJson<T>> {
  const result = await apiFetch(input, init);
  if (!result.ok) return result;
  try {
    return { ok: true, data: (await result.response.json()) as T, response: result.response };
  } catch {
    return { ok: false, error: messages.unexpected, status: result.response.status };
  }
}
