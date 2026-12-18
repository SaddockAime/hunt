"use server";

import { headers } from "next/headers";
import { z } from "zod";

import { ActionError, publicAction } from "@/lib/action";
import { clientIp, trustsProxy } from "@/lib/auth/client-ip";
import { knownBrowser } from "@/lib/auth/known-browser";
import { startLoginAttempt } from "@/lib/auth/login-throttle";
import { codeMatches, CODE_FILE, forgetCode } from "@/lib/auth/owner-code";
import { MIN_PASSWORD_LENGTH, passwordIsSet, savePassword } from "@/lib/auth/password-store";
import { startSession } from "@/lib/auth/session";
import { pausedForNewBrowsersMessage, tooManyAttemptsMessage } from "@/lib/auth/throttle";
import { prisma } from "@/lib/prisma";

const ALREADY_SET = "A password is already set. Sign in with it instead.";

/**
 * hunt: chooses the sign-in password on the first run, with the setup code
 * from hunt's data folder (owner-code.ts), then signs in and goes on to the
 * setup guide. Tries count like sign-ins, so the code can't be guessed.
 * Refused once a password is set.
 */
export const choosePassword = publicAction(
  z.object({ code: z.string().max(64), password: z.string(), confirm: z.string() }),
  async ({ code, password, confirm }) => {
    if (passwordIsSet()) throw new ActionError(ALREADY_SET);
    // Before the code is tried, so a typo in the password doesn't use up a try.
    if (password.length < MIN_PASSWORD_LENGTH) throw new ActionError(`Use at least ${MIN_PASSWORD_LENGTH} characters.`);
    if (password !== confirm) throw new ActionError("The two passwords aren't the same.");

    const attempt = await startLoginAttempt(prisma, { ip: clientIp(await headers()), browser: await knownBrowser(), ipTrusted: trustsProxy() });
    if (!attempt.allowed) {
      const message = attempt.limit === "everyone" ? pausedForNewBrowsersMessage : tooManyAttemptsMessage;
      throw new ActionError(message(attempt.waitMs));
    }
    if (!codeMatches("setup", code)) {
      throw new ActionError(`That code isn't right. Check it in ${CODE_FILE.setup}: after five wrong tries, hunt writes a new one there.`);
    }
    if (!(await savePassword(password))) throw new ActionError(ALREADY_SET);
    forgetCode("setup");
    await attempt.succeeded();
    await startSession({ persistent: true });
    return { redirectTo: "/welcome" };
  },
);
