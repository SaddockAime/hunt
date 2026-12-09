"use server";

import { z } from "zod";

import { ActionError, publicAction } from "@/lib/action";
import { firstRunTokenMatches, MIN_PASSWORD_LENGTH, passwordIsSet, savePassword } from "@/lib/auth/password-store";
import { startSession } from "@/lib/auth/session";

/**
 * hunt: chooses the sign-in password on the first run, with the one-time
 * token from the server's log (or hunt.sh), then signs in and goes on to the
 * setup guide. Refused once a password is set.
 */
export const choosePassword = publicAction(
  z.object({ token: z.string(), password: z.string(), confirm: z.string() }),
  async ({ token, password, confirm }) => {
    if (passwordIsSet()) throw new ActionError("A password is already set. Sign in with it instead.");
    if (!firstRunTokenMatches(token)) {
      throw new ActionError("This setup link isn't valid. Use the link hunt.sh opened, or the one in the server's log.");
    }
    if (password.length < MIN_PASSWORD_LENGTH) throw new ActionError(`Use at least ${MIN_PASSWORD_LENGTH} characters.`);
    if (password !== confirm) throw new ActionError("The two passwords aren't the same.");
    if (!(await savePassword(password))) throw new ActionError("A password is already set. Sign in with it instead.");
    await startSession({ persistent: true });
    return { redirectTo: "/welcome" };
  },
);
