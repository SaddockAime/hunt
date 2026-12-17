import type { ActionResult } from "@/lib/action";
import { messages } from "@/lib/messages";

// Calling a Server Action from the browser can fail in ways its own result
// can't describe: the connection drops, the server restarts, or the page is
// from before an update and the action no longer exists. Those reject the
// promise instead of returning `{ ok: false }`.

/** Whether an error is Next's own way of leaving the page (redirect(), notFound()), which must carry on to Next. */
export function isNavigation(error: unknown): boolean {
  const digest = typeof error === "object" && error !== null && "digest" in error ? (error as { digest: unknown }).digest : undefined;
  return typeof digest === "string" && /^NEXT_(REDIRECT|NOT_FOUND|HTTP_ERROR_FALLBACK)/.test(digest);
}

/** What to tell people when a call to the server threw, in words that say what to do. */
export function describeCallFailure(error: unknown): string {
  const message = error instanceof Error ? error.message : "";
  // After an update the open page still holds ids of actions the new build no longer has.
  if (/failed to find server action|server action .* not found/i.test(message)) return messages.updated;
  const offline = typeof navigator !== "undefined" && navigator.onLine === false;
  // fetch() rejects when nothing answers: Chrome's "Failed to fetch", Safari's "Load failed", Firefox's "NetworkError…". Other TypeErrors are bugs, not the connection.
  if (offline || /networkerror|failed to fetch|load failed|fetch failed|network request failed/i.test(message)) return messages.offline;
  return messages.unexpected;
}

/**
 * Calls a Server Action and always gives back an ActionResult: a call that
 * threw becomes `{ ok: false }` with a message, so the caller's busy state
 * ends and `toastResult` can show it, instead of the screen being replaced by
 * the error page.
 *
 *     const result = toastResult(await callAction(() => markSent({ id })));
 */
export async function callAction<T>(run: () => Promise<ActionResult<T>>): Promise<ActionResult<T>> {
  try {
    return await run();
  } catch (error) {
    if (isNavigation(error)) throw error;
    console.error("A call to the server failed:", error);
    return { ok: false, error: describeCallFailure(error) };
  }
}
