"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { z } from "zod";

import { action, ActionError } from "@/lib/action";
import { clientIp, trustsProxy } from "@/lib/auth/client-ip";
import { knownBrowser } from "@/lib/auth/known-browser";
import { startLoginAttempt } from "@/lib/auth/login-throttle";
import { passwordMatches, startSession } from "@/lib/auth/session";
import { pausedForNewBrowsersMessage, tooManyAttemptsMessage } from "@/lib/auth/throttle";
import { newTotpKey, otpauthUrl } from "@/lib/auth/totp";
import { replaceRecoveryCodes, turnOffTwoStep, turnOnTwoStep, twoStepIsOn } from "@/lib/auth/two-step-store";
import { isDesktopApp } from "@/lib/desktop";
import { env } from "@/lib/env";
import { prisma } from "@/lib/prisma";
import { requestOrigin } from "@/lib/settings-views";

// hunt: Settings → Sign-in. Two-step sign-in is turned on with the password
// and a code from the authenticator; turning it off or making new recovery
// codes asks for the password again too, so an unlocked screen isn't enough.
// Each of those counts as a sign-in attempt, with the same limits.

const NOT_HERE = "On this computer, the desktop app signs you in, so there's no two-step sign-in to set up.";
const WRONG_PASSWORD = "That's not your password.";

/** The authenticator's entry names the server, never the user. */
async function accountName(): Promise<string> {
  try {
    return new URL(env.DOSSIER_PUBLIC_URL ?? (await requestOrigin())).host;
  } catch {
    return "hunt";
  }
}

/** A new key to add to the authenticator app. Nothing is saved until a code from it is shown. */
export const startTwoStep = action(z.object({}), async () => {
  if (isDesktopApp()) throw new ActionError(NOT_HERE);
  const key = newTotpKey();
  return { key, url: otpauthUrl(key, await accountName()) };
});

/**
 * The password again, counted like a sign-in attempt (the same limits, in
 * login-throttle.ts), so an unlocked browser can't be used to guess it.
 * Call `succeeded` once the rest of the request went through.
 */
async function passwordAgain(password: string): Promise<{ succeeded: () => Promise<void> }> {
  const attempt = await startLoginAttempt(prisma, { ip: clientIp(await headers()), browser: await knownBrowser(), ipTrusted: trustsProxy() });
  if (!attempt.allowed) throw new ActionError((attempt.limit === "everyone" ? pausedForNewBrowsersMessage : tooManyAttemptsMessage)(attempt.waitMs));
  if (!(await passwordMatches(password))) throw new ActionError(WRONG_PASSWORD);
  return attempt;
}

/**
 * Turns it on once the password is right and the code shows the app has the
 * key; the recovery codes come back once. Every other browser is signed out
 * (the session's mark changes), and this one gets a new session.
 */
export const confirmTwoStep = action(
  z.object({ key: z.string().regex(/^[A-Z2-7]{16,64}$/), code: z.string().max(20), password: z.string().max(1000) }),
  async ({ key, code, password }, { toast, session }) => {
    if (isDesktopApp()) throw new ActionError(NOT_HERE);
    if (twoStepIsOn()) throw new ActionError("Two-step sign-in is already on. Turn it off first to use another app.");
    const attempt = await passwordAgain(password);
    const codes = turnOnTwoStep(key, code);
    if (!codes) throw new ActionError("That code didn't work. Type the 6 digits your app shows now for hunt.");
    await attempt.succeeded();
    await startSession({ persistent: session.persistent });
    revalidatePath("/settings");
    toast("Two-step sign-in is on. Other browsers were signed out.");
    return { codes };
  },
);

export const newRecoveryCodes = action(z.object({ password: z.string().max(1000) }), async ({ password }) => {
  const attempt = await passwordAgain(password);
  const codes = replaceRecoveryCodes();
  if (!codes) throw new ActionError("Two-step sign-in is off, so there are no recovery codes.");
  await attempt.succeeded();
  revalidatePath("/settings");
  return { codes };
});

export const stopTwoStep = action(z.object({ password: z.string().max(1000) }), async ({ password }, { toast, session }) => {
  const attempt = await passwordAgain(password);
  if (twoStepIsOn()) turnOffTwoStep();
  await attempt.succeeded();
  // The session's mark changed with it: this browser stays signed in, the others sign in again.
  await startSession({ persistent: session.persistent });
  revalidatePath("/settings");
  toast("Two-step sign-in is off. Your password alone signs you in.");
  return null;
});
