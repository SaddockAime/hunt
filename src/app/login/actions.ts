"use server";

import { redirect } from "next/navigation";
import { z } from "zod";

import { ActionError, publicAction } from "@/lib/action";
import { countedAttempt } from "@/lib/auth/guard";
import { rememberBrowser } from "@/lib/auth/known-browser";
import { safeNextPath } from "@/lib/auth/next-path";
import { hashPassword, verifyPassword } from "@/lib/auth/password-hash";
import { startSession } from "@/lib/auth/session";
import { readTwoStep, secondStepPasses } from "@/lib/auth/two-step";
import { userByEmail } from "@/lib/auth/users";
import { runAs } from "@/lib/current-user";
import { loadProfileName } from "@/lib/profile-data";

import { loginMessages } from "./messages";

let nobody: Promise<string> | undefined;
/** Checked when there's no such account, so the answer takes as long either way. */
const nobodysHash = () => (nobody ??= hashPassword("nobody"));

/**
 * Signs in with an email and password (PRD AUTH-1, AUTH-4), and the second
 * step when the account has it. Attempts are rate-limited per IP and account,
 * or per IP and browser for a browser that signed in before (AUTH-5, #334).
 * Returns where to go next: the requested page if it's on this site, or the
 * dashboard.
 */
export const signIn = publicAction(
  z.object({
    email: z.string().max(254),
    password: z.string().max(1000),
    /** The authenticator's code or a recovery code, when two-step sign-in is on. */
    code: z.string().max(64).optional(),
    remember: z.boolean(),
    next: z.string().optional(),
  }),
  async ({ email, password, code = "", remember, next }, { toast }) => {
    if (!email.trim() || !password) throw new ActionError(loginMessages.empty);

    const user = await userByEmail(email);
    const attempt = await countedAttempt(email.trim().toLowerCase(), user);
    const matches = await verifyPassword(password, user?.passwordHash || (await nobodysHash()));
    if (!user || !matches) throw new ActionError(loginMessages.wrong);
    if (user.disabledAt) throw new ActionError(loginMessages.off);
    // Two-step sign-in was on, and what's saved for it is damaged: the password alone doesn't get in.
    if (readTwoStep(user.twoStep) === "unreadable") throw new ActionError(loginMessages.twoStepUnreadable);
    // Counted as an attempt like the password, so codes can't be guessed either.
    if (!(await secondStepPasses(user, code))) throw new ActionError(code.trim() ? loginMessages.wrongCode : loginMessages.needCode);
    await attempt.succeeded();

    await startSession(user, { persistent: remember });
    await rememberBrowser(user);
    const firstName = (await runAs(user.id, () => loadProfileName())).trim().split(/\s+/)[0] || "there";
    toast(`Welcome back, ${firstName}.`);
    return { redirectTo: safeNextPath(next) };
  },
);

/** What the sign-in form shows after a submit that `signInWithForm` handled. */
export type SignInFormState = { error: string; email: string } | null;

/**
 * `signIn` for the form's own submit, which the browser makes before the
 * page's scripts have run or when they're off (#187). It posts, so the
 * password never ends up in the URL. Goes on to the next page, or returns the
 * error for the page to show. There's no welcome toast this way.
 */
export async function signInWithForm(_previous: SignInFormState, form: FormData): Promise<SignInFormState> {
  const email = text(form, "email");
  const result = await signIn({
    email,
    password: text(form, "password"),
    code: text(form, "code") || undefined,
    remember: form.get("remember") === "on",
    next: text(form, "next") || undefined,
  });
  if (!result.ok) return { error: result.error, email };
  redirect(result.data.redirectTo);
}

function text(form: FormData, name: string): string {
  const value = form.get(name);
  return typeof value === "string" ? value : "";
}
