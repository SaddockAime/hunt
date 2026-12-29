import "server-only";

import { unstable_rethrow } from "next/navigation";
import { z } from "zod";

import { AiError } from "@/lib/ai/errors";
import { getSession, type Session } from "@/lib/auth/session";
import { errorReference } from "@/lib/error-reference";
import { logServerError, logServerWarning } from "@/lib/log";
import { messages } from "@/lib/messages";

/**
 * What every Server Action returns. `error` is written for the user. `toast`
 * is an optional confirmation the client shows, e.g. "Marked as sent."
 */
export type ActionResult<T> =
  | { ok: true; data: T; toast?: string }
  | {
      ok: false;
      error: string;
      /** Messages per input field when validation failed. */
      fieldErrors?: Partial<Record<string, string[]>>;
      /** For an unexpected failure: the code in the server log's line for it, shown with the message. */
      errorId?: string;
    };

/** Throw from an action handler to fail with a message the user sees as is. */
export class ActionError extends Error {
  override name = "ActionError";
}

export type ActionContext = {
  session: Session;
  /** Shows a toast after the action succeeds. */
  toast: (message: string) => void;
};

/**
 * Defines a Server Action. The action checks the session, validates its input
 * with `schema`, runs `handler` and returns an `ActionResult`: unexpected
 * errors are logged and turned into a generic message, so the client never
 * sees stack traces or data. `redirect()` and `notFound()` still work inside
 * the handler.
 *
 * Export the result from a `"use server"` file:
 *
 *     export const renameTheme = action(
 *       z.object({ id: z.string(), name: z.string().min(1) }),
 *       async ({ id, name }, { toast }) => { ... },
 *     );
 */
export function action<S extends z.ZodType, T>(
  schema: S,
  handler: (input: z.output<S>, context: ActionContext) => Promise<T>,
): (input: z.input<S>) => Promise<ActionResult<T>> {
  return async (input) => {
    const session = await getSession();
    if (!session) return { ok: false, error: messages.signedOut };
    return run(schema, input, (data, toast) => handler(data, { session, toast }));
  };
}

/** Like `action()`, for what only the person who runs this copy may change. */
export function adminAction<S extends z.ZodType, T>(
  schema: S,
  handler: (input: z.output<S>, context: ActionContext) => Promise<T>,
): (input: z.input<S>) => Promise<ActionResult<T>> {
  return action(schema, (input, context) => {
    if (!context.session.admin) throw new ActionError("Only the person who runs this copy of hunt can change that.");
    return handler(input, context);
  });
}

/**
 * Like `action()`, but for the few actions that must work signed out, such
 * as signing in. Anyone can call it, so it must not return private data.
 */
export function publicAction<S extends z.ZodType, T>(
  schema: S,
  handler: (input: z.output<S>, context: Omit<ActionContext, "session">) => Promise<T>,
): (input: z.input<S>) => Promise<ActionResult<T>> {
  return async (input) => run(schema, input, (data, toast) => handler(data, { toast }));
}

async function run<S extends z.ZodType, T>(
  schema: S,
  input: unknown,
  handler: (input: z.output<S>, toast: (message: string) => void) => Promise<T>,
): Promise<ActionResult<T>> {
  const parsed = schema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: messages.invalidInput,
      fieldErrors: z.flattenError(parsed.error).fieldErrors,
    };
  }

  let toast: string | undefined;
  try {
    const data = await handler(parsed.data, (message) => {
      toast = message;
    });
    return toast === undefined ? { ok: true, data } : { ok: true, data, toast };
  } catch (error) {
    unstable_rethrow(error);
    if (error instanceof ActionError) return { ok: false, error: error.message };
    // An AI call that failed has a message written for people ("Check your key", "out of credit"); hiding it behind "Something went wrong" helps nobody.
    if (error instanceof AiError) {
      logServerWarning("action", `AI call failed: ${error.kind}${error.detail ? ` (${error.detail})` : ""}`);
      return { ok: false, error: error.message };
    }
    const errorId = errorReference();
    logServerError("action", error, errorId);
    return { ok: false, error: messages.unexpected, errorId };
  }
}
