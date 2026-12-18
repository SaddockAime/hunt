"use server";

import { headers } from "next/headers";
import { z } from "zod";

import { ActionError, publicAction } from "@/lib/action";
import { clientIp, trustsProxy } from "@/lib/auth/client-ip";
import { knownBrowser } from "@/lib/auth/known-browser";
import { startLoginAttempt } from "@/lib/auth/login-throttle";
import { MIN_PASSWORD_LENGTH, replacePassword } from "@/lib/auth/password-store";
import { codeMatches, forgetCode, makeCode, RESET_CODE_MINUTES } from "@/lib/auth/owner-code";
import { startSession } from "@/lib/auth/session";
import { pausedForNewBrowsersMessage, tooManyAttemptsMessage } from "@/lib/auth/throttle";
import { turnOffTwoStep } from "@/lib/auth/two-step-store";
import { isDesktopApp } from "@/lib/desktop";
import { env } from "@/lib/env";
import { prisma } from "@/lib/prisma";

/** Whether a reset can work here: the desktop app has no password, and DOSSIER_PASSWORD is changed in the settings file. */
function refuseWhenItCantWork(): void {
  if (isDesktopApp()) throw new ActionError("The desktop app has no password to forget: it signs you in.");
  if (env.DOSSIER_PASSWORD) throw new ActionError("This password is set with DOSSIER_PASSWORD in hunt's settings file. Change it there and restart hunt.");
}

/** hunt: "Make a reset code": writes it to the data folder (owner-code.ts). */
export const askForResetCode = publicAction(z.object({}), async () => {
  refuseWhenItCantWork();
  makeCode("reset");
  return {};
});

/**
 * hunt: a new password with the reset code. Two-step sign-in goes too, as
 * whoever lost the password may have lost the phone; tries count like
 * sign-ins, so codes can't be guessed. Then signs in.
 */
export const resetPassword = publicAction(
  z.object({ code: z.string().max(64), password: z.string(), confirm: z.string() }),
  async ({ code, password, confirm }) => {
    refuseWhenItCantWork();
    // Before the code is tried, so a typo in the password doesn't use up a try.
    if (password.length < MIN_PASSWORD_LENGTH) throw new ActionError(`Use at least ${MIN_PASSWORD_LENGTH} characters.`);
    if (password !== confirm) throw new ActionError("The two passwords aren't the same.");

    const attempt = await startLoginAttempt(prisma, { ip: clientIp(await headers()), browser: await knownBrowser(), ipTrusted: trustsProxy() });
    if (!attempt.allowed) {
      const message = attempt.limit === "everyone" ? pausedForNewBrowsersMessage : tooManyAttemptsMessage;
      throw new ActionError(message(attempt.waitMs));
    }
    if (!codeMatches("reset", code)) {
      throw new ActionError(`That code isn't right, or it's more than ${RESET_CODE_MINUTES} minutes old. Check it, or make a new one.`);
    }
    await replacePassword(password);
    turnOffTwoStep();
    forgetCode("reset");
    await attempt.succeeded();
    await startSession({ persistent: false });
    return { redirectTo: "/" };
  },
);
