"use server";

import { z } from "zod";

import { ActionError, publicAction } from "@/lib/action";
import { countedAttempt, refuseBadPassword } from "@/lib/auth/guard";
import { rememberBrowser } from "@/lib/auth/known-browser";
import { CODE_FILE, codeMatches, forgetCode } from "@/lib/auth/owner-code";
import { startSession } from "@/lib/auth/session";
import { createFirstUser, emailSchema, hasAccounts } from "@/lib/auth/users";

const ALREADY_SET = "This copy of hunt has an account already. Sign in instead.";

/**
 * Makes the first account, the admin, with the setup code from hunt's data
 * folder (owner-code.ts), then signs in and goes on to the setup guide. Tries
 * count like sign-ins, so the code can't be guessed. Refused once anyone has
 * an account.
 */
export const makeFirstAccount = publicAction(
  z.object({ code: z.string().max(64), email: z.string().max(254), password: z.string().max(1000), confirm: z.string().max(1000) }),
  async ({ code, password, confirm, ...input }) => {
    if (await hasAccounts()) throw new ActionError(ALREADY_SET);
    const email = emailSchema.safeParse(input.email);
    if (!email.success) throw new ActionError(email.error.issues[0].message);
    refuseBadPassword(password, confirm);

    const attempt = await countedAttempt("setup");
    if (!codeMatches(code)) {
      throw new ActionError(`That code isn't right. Check it in ${CODE_FILE}: after five wrong tries, hunt writes a new one there.`);
    }
    const user = await createFirstUser(email.data, password);
    if (!user) throw new ActionError(ALREADY_SET);
    forgetCode();
    await attempt.succeeded();
    await startSession(user, { persistent: true });
    await rememberBrowser(user);
    return { redirectTo: "/welcome" };
  },
);
