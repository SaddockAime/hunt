"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { action, ActionError } from "@/lib/action";
import { countedAttempt, refuseBadPassword } from "@/lib/auth/guard";
import { rememberBrowser } from "@/lib/auth/known-browser";
import { hashPassword, verifyPassword } from "@/lib/auth/password-hash";
import { startSession } from "@/lib/auth/session";
import { newTotpKey, otpauthUrl } from "@/lib/auth/totp";
import { readTwoStep, replaceRecoveryCodes, turnOffTwoStep, turnOnTwoStep } from "@/lib/auth/two-step";
import { env } from "@/lib/env";
import { prisma } from "@/lib/prisma";
import { requestOrigin } from "@/lib/settings-views";

// Settings → Sign-in. The password is changed, and two-step sign-in turned on
// or off, only with the password again, so an unlocked screen isn't enough.
// Each of those counts as a sign-in attempt, with the same limits.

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
  const key = newTotpKey();
  return { key, url: otpauthUrl(key, await accountName()) };
});

/**
 * The password again, counted like a sign-in attempt, so an unlocked browser
 * can't be used to guess it. Call `succeeded` once the rest of the request
 * went through.
 */
async function passwordAgain(userId: string, password: string) {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
  const attempt = await countedAttempt(user.email, user);
  if (!(await verifyPassword(password, user.passwordHash))) throw new ActionError(WRONG_PASSWORD);
  return { user, succeeded: attempt.succeeded };
}

/** The account changed, so its sessions' mark did too: this browser gets a new session, the others sign in again. */
async function staySignedIn(userId: string, persistent: boolean): Promise<void> {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
  await startSession(user, { persistent });
  await rememberBrowser(user);
}

export const changePassword = action(
  z.object({ current: z.string().max(1000), password: z.string().max(1000), confirm: z.string().max(1000) }),
  async ({ current, password, confirm }, { toast, session }) => {
    refuseBadPassword(password, confirm);
    const { succeeded } = await passwordAgain(session.userId, current);
    await prisma.user.update({ where: { id: session.userId }, data: { passwordHash: await hashPassword(password) } });
    await succeeded();
    await staySignedIn(session.userId, session.persistent);
    toast("Password changed. Other browsers were signed out.");
    return null;
  },
);

/**
 * Turns it on once the password is right and the code shows the app has the
 * key; the recovery codes come back once.
 */
export const confirmTwoStep = action(
  z.object({ key: z.string().regex(/^[A-Z2-7]{16,64}$/), code: z.string().max(20), password: z.string().max(1000) }),
  async ({ key, code, password }, { toast, session }) => {
    const { user, succeeded } = await passwordAgain(session.userId, password);
    if (readTwoStep(user.twoStep)) throw new ActionError("Two-step sign-in is already on. Turn it off first to use another app.");
    const codes = await turnOnTwoStep(user.id, key, code);
    if (!codes) throw new ActionError("That code didn't work. Type the 6 digits your app shows now for hunt.");
    await succeeded();
    await staySignedIn(user.id, session.persistent);
    revalidatePath("/settings");
    toast("Two-step sign-in is on. Other browsers were signed out.");
    return { codes };
  },
);

export const newRecoveryCodes = action(z.object({ password: z.string().max(1000) }), async ({ password }, { session }) => {
  const { user, succeeded } = await passwordAgain(session.userId, password);
  const codes = await replaceRecoveryCodes(user);
  if (!codes) throw new ActionError("Two-step sign-in is off, so there are no recovery codes.");
  await succeeded();
  revalidatePath("/settings");
  return { codes };
});

export const stopTwoStep = action(z.object({ password: z.string().max(1000) }), async ({ password }, { toast, session }) => {
  const { user, succeeded } = await passwordAgain(session.userId, password);
  await turnOffTwoStep(user.id);
  await succeeded();
  await staySignedIn(user.id, session.persistent);
  revalidatePath("/settings");
  toast("Two-step sign-in is off. Your password alone signs you in.");
  return null;
});
