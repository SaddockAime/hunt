"use server";

import { z } from "zod";

import { ActionError, publicAction } from "@/lib/action";
import { countedAttempt, refuseBadPassword } from "@/lib/auth/guard";
import { takeInvite } from "@/lib/auth/invites";
import { rememberBrowser } from "@/lib/auth/known-browser";
import { startSession } from "@/lib/auth/session";
import { createUser, emailSchema, EmailTaken, hasAccounts } from "@/lib/auth/users";
import { prisma } from "@/lib/prisma";
import { loadInstallSettings } from "@/lib/settings-data";

/**
 * Makes an account, with an invite code unless sign-up is open, then signs in
 * and goes on to the setup guide. Every try counts towards the sign-in limits
 * and isn't cleared, so accounts can't be made in bulk.
 */
export const signUp = publicAction(
  z.object({ invite: z.string().max(64).default(""), email: z.string().max(254), password: z.string().max(1000), confirm: z.string().max(1000) }),
  async ({ invite, password, confirm, ...input }) => {
    if (!(await hasAccounts())) throw new ActionError("This copy of hunt has no first account yet.");
    const email = emailSchema.safeParse(input.email);
    if (!email.success) throw new ActionError(email.error.issues[0].message);
    refuseBadPassword(password, confirm);
    await countedAttempt(`sign-up:${email.data}`);

    const { signUpOpen } = await loadInstallSettings();
    try {
      const user = await prisma.$transaction(async (tx) => {
        if (!signUpOpen && !(await takeInvite(invite, tx))) throw new ActionError("That invite code doesn't work. It may be used up or too old.");
        return createUser({ email: email.data, password }, tx);
      });
      await startSession(user, { persistent: true });
      await rememberBrowser(user);
    } catch (error) {
      if (error instanceof EmailTaken) throw new ActionError("That email has an account already. Sign in, or use “Forgot your password?”.");
      throw error;
    }
    return { redirectTo: "/welcome" };
  },
);
