"use server";

import { after } from "next/server";
import { z } from "zod";

import { ActionError, publicAction } from "@/lib/action";
import { countedAttempt, refuseBadPassword } from "@/lib/auth/guard";
import { rememberBrowser } from "@/lib/auth/known-browser";
import { sendResetLink, useResetLink } from "@/lib/auth/password-reset";
import { startSession } from "@/lib/auth/session";
import { emailSchema } from "@/lib/auth/users";
import { canSendMail } from "@/lib/server-mail";

const USED_UP = "This link was used already or is too old. Ask for a new one.";

/** "Forgot your password?": mails a link. The answer is the same whether or not the email has an account. */
export const askForResetLink = publicAction(z.object({ email: z.string().max(254) }), async (input) => {
  const email = emailSchema.safeParse(input.email);
  if (!email.success) throw new ActionError(email.error.issues[0].message);
  // Counted apart from sign-ins, and never cleared.
  await countedAttempt(`reset:${email.data}`);
  // Sent after the answer, so how long it takes doesn't say whether there's an account.
  after(() => sendResetLink(email.data));
  return {
    done: canSendMail()
      ? "If that email has an account, a link is on its way. It works for an hour."
      : "If that email has an account, the link is in hunt's log now. This copy sends no mail, so ask whoever runs it.",
  };
});

/** A new password through the mailed link, then signs in. */
export const chooseNewPassword = publicAction(
  z.object({ token: z.string().max(100), password: z.string().max(1000), confirm: z.string().max(1000) }),
  async ({ token, password, confirm }) => {
    refuseBadPassword(password, confirm);
    const user = await useResetLink(token, password);
    if (!user) throw new ActionError(USED_UP);
    await startSession(user, { persistent: false });
    await rememberBrowser(user);
    return { redirectTo: "/" };
  },
);
