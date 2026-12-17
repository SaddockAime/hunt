"use client";

import { useEffect, useState, useSyncExternalStore } from "react";

import type { ActionResult } from "@/lib/action";
import { describeCallFailure, isNavigation } from "@/lib/call-action";
import { messages } from "@/lib/messages";

/** How long a toast without an action stays on screen. */
export const TOAST_DURATION_MS = 3200;
/** An error is something to read and act on, so it stays longer. */
export const ERROR_TOAST_DURATION_MS = 8000;
/** How many toasts may wait behind an error. */
const MAX_WAITING = 3;

export type ToastAction = { label: string; onClick: () => void };

type Toast = { id: number; message: string; action?: ToastAction; error?: boolean };

// One toast at a time. A new one replaces the current one, except that an
// error isn't replaced before it's been read: what comes next waits its turn.
let current: Toast | null = null;
let waiting: Toast[] = [];
let nextId = 1;
const listeners = new Set<() => void>();

function publish(next: Toast | null) {
  current = next;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function dismiss(id: number) {
  if (current?.id === id) publish(waiting.shift() ?? null);
}

/**
 * Shows a short confirmation or friendly error at the bottom of the screen.
 * With an `action`, the toast gets a button (e.g. Undo) and stays until it's
 * used, dismissed or replaced, so there's no time limit on it (WCAG 2.2.1).
 * An `error` stays longer and is announced at once by screen readers.
 */
export function toast(message: string, options: { action?: ToastAction; error?: boolean } = {}): void {
  const next: Toast = { id: nextId++, message, action: options.action, error: options.error };
  if (current?.error) {
    // The same message again, e.g. from a button pressed twice, is still the one on screen or waiting.
    if (current.message === message || waiting.some((toast) => toast.message === message)) return;
    waiting = [...waiting, next].slice(-MAX_WAITING);
    return;
  }
  publish(next);
}

/** The message of a failed result: the first field's, when it says what to fix, otherwise the general one. */
function failureMessage(result: { error: string; fieldErrors?: Partial<Record<string, string[]>>; errorId?: string }): string {
  const first = Object.values(result.fieldErrors ?? {}).flat().find(Boolean);
  const message = first ?? result.error;
  // An unexpected failure's code, to look for in the server's log.
  return result.errorId ? `${message} (reference ${result.errorId})` : message;
}

/**
 * Shows a call to the server that threw (the connection dropped, the page is
 * from before an update) as an error toast. For a `catch`; a redirect isn't
 * a failure and carries on to Next.
 */
export function toastCallFailure(error: unknown): void {
  if (isNavigation(error)) throw error;
  console.error("A call to the server failed:", error);
  toast(describeCallFailure(error), { error: true });
}

/**
 * Shows a Server Action's outcome: its `toast` when it succeeded, its error
 * when it failed. Returns the result, so it can wrap the call:
 *
 *     const result = toastResult(await markSent({ id }));
 *
 * Being signed out gets a Sign in button, since nothing else will work until then.
 */
export function toastResult<T>(result: ActionResult<T>): ActionResult<T> {
  if (!result.ok) {
    if (result.error === messages.signedOut) {
      // A whole page load, not a client navigation: nothing from the old session should stay in memory.
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination
      toast(result.error, { error: true, action: { label: "Sign in", onClick: () => window.location.assign("/login") } });
    } else {
      toast(failureMessage(result), { error: true });
    }
  } else if (result.toast) toast(result.toast);
  return result;
}

/**
 * Renders the current toast. Mounted once in the root layout. The live
 * region is always present, so screen readers announce each new message.
 * The timer of a toast without an action pauses while the pointer or keyboard
 * focus is on it.
 */
export function Toaster() {
  const shown = useSyncExternalStore(subscribe, () => current, () => null);
  // The toast the pointer or keyboard focus is on. Tied to its id, so a new
  // toast is never paused by an old one.
  const [pausedId, setPausedId] = useState<number | null>(null);
  const paused = shown !== null && pausedId === shown.id;

  // A call to the server that failed where nothing was waiting to catch it (a `.then` without a `.catch`):
  // when it's the connection or an update that did it, say so instead of leaving the button dead.
  useEffect(() => {
    const onRejection = (event: PromiseRejectionEvent) => {
      const message = describeCallFailure(event.reason);
      if (message === messages.offline || message === messages.updated) toast(message, { error: true });
    };
    window.addEventListener("unhandledrejection", onRejection);
    return () => window.removeEventListener("unhandledrejection", onRejection);
  }, []);

  useEffect(() => {
    if (!shown || shown.action || paused) return;
    const timer = setTimeout(() => dismiss(shown.id), shown.error ? ERROR_TOAST_DURATION_MS : TOAST_DURATION_MS);
    return () => clearTimeout(timer);
  }, [shown, paused]);

  const body = shown && (
    <div
      key={shown.id}
      onMouseEnter={() => setPausedId(shown.id)}
      onMouseLeave={() => setPausedId(null)}
      onFocus={() => setPausedId(shown.id)}
      onBlur={() => setPausedId(null)}
      className="pointer-events-auto flex max-w-[520px] items-baseline gap-4 rounded-toast bg-inverse px-[18px] py-3 text-sm text-on-inverse shadow-toast motion-safe:animate-toast-in"
    >
      <span>{shown.message}</span>
      {shown.action && (
        <button
          type="button"
          onClick={() => {
            dismiss(shown.id);
            shown.action?.onClick();
          }}
          className="shrink-0 font-medium underline underline-offset-3 focus-visible:outline-on-inverse"
        >
          {shown.action.label}
        </button>
      )}
      {shown.action && (
        <button
          type="button"
          onClick={() => dismiss(shown.id)}
          className="shrink-0 text-on-inverse-muted hover:text-on-inverse focus-visible:outline-on-inverse"
        >
          Dismiss
        </button>
      )}
    </div>
  );

  // Two live regions, always present: a confirmation is announced when the
  // screen reader has a moment, an error at once.
  return (
    <div
      // hunt: above the tab bar on a narrow screen.
      className="pointer-events-none fixed inset-x-0 bottom-7 z-40 flex justify-center px-4 max-lg:bottom-[calc(72px+env(safe-area-inset-bottom))]"
    >
      <div role="status" aria-live="polite" className="flex justify-center">
        {shown?.error ? null : body}
      </div>
      <div role="alert" className="flex justify-center">
        {shown?.error ? body : null}
      </div>
    </div>
  );
}
