"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { action, ActionError } from "@/lib/action";
import { passwordMatches } from "@/lib/auth/session";
import { newTotpKey, otpauthUrl } from "@/lib/auth/totp";
import { replaceRecoveryCodes, turnOffTwoStep, turnOnTwoStep, twoStepIsOn } from "@/lib/auth/two-step-store";
import { isDesktopApp } from "@/lib/desktop";
import { env } from "@/lib/env";
import { requestOrigin } from "@/lib/settings-views";

// hunt: Settings → Sign-in. Two-step sign-in is turned on by showing a code
// from the authenticator; turning it off or making new recovery codes asks
// for the password again, so an unlocked screen isn't enough.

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

/** Turns it on once the code shows the app has the key; the recovery codes come back once. */
export const confirmTwoStep = action(
  z.object({ key: z.string().regex(/^[A-Z2-7]{16,64}$/), code: z.string().max(20) }),
  async ({ key, code }, { toast }) => {
    if (isDesktopApp()) throw new ActionError(NOT_HERE);
    if (twoStepIsOn()) throw new ActionError("Two-step sign-in is already on. Turn it off first to use another app.");
    const codes = turnOnTwoStep(key, code);
    if (!codes) throw new ActionError("That code didn't work. Type the 6 digits your app shows now for hunt.");
    revalidatePath("/settings");
    toast("Two-step sign-in is on.");
    return { codes };
  },
);

export const newRecoveryCodes = action(z.object({ password: z.string() }), async ({ password }) => {
  if (!(await passwordMatches(password))) throw new ActionError(WRONG_PASSWORD);
  const codes = replaceRecoveryCodes();
  if (!codes) throw new ActionError("Two-step sign-in is off, so there are no recovery codes.");
  revalidatePath("/settings");
  return { codes };
});

export const stopTwoStep = action(z.object({ password: z.string() }), async ({ password }, { toast }) => {
  if (!(await passwordMatches(password))) throw new ActionError(WRONG_PASSWORD);
  if (twoStepIsOn()) turnOffTwoStep();
  revalidatePath("/settings");
  toast("Two-step sign-in is off. Your password alone signs you in.");
  return null;
});
