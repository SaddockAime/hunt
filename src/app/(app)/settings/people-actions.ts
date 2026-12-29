"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { ActionError, adminAction } from "@/lib/action";
import { createInvite } from "@/lib/auth/invites";
import { resetLink } from "@/lib/auth/password-reset";
import { removeAccount } from "@/lib/auth/remove-account";
import { prisma } from "@/lib/prisma";
import { publicUrl } from "@/lib/server-mail";
import { saveSettings } from "@/lib/settings-data";

// Settings → People, for whoever runs this copy: who can make an account, and
// the accounts there are. What people entered stays theirs: nothing here reads it.

const account = z.object({ id: z.string().min(1) });

/** No one changes their own account from here, so there's always an admin left. */
function notYourself(id: string, userId: string): void {
  if (id === userId) throw new ActionError("That's your own account. Another admin can change it.");
}

export const setSignUpOpen = adminAction(z.object({ open: z.boolean() }), async ({ open }) => {
  await saveSettings({ signUpOpen: open });
  revalidatePath("/settings");
  return null;
});

export const makeInvite = adminAction(
  z.object({ note: z.string().trim().max(100), uses: z.number().int().min(1).max(1000), days: z.number().int().min(1).max(365).nullable() }),
  async (input) => {
    const { code } = await createInvite(input);
    revalidatePath("/settings");
    return { link: `${publicUrl()}/sign-up?invite=${code}` };
  },
);

export const removeInvite = adminAction(z.object({ code: z.string().min(1) }), async ({ code }) => {
  await prisma.invite.deleteMany({ where: { code } });
  revalidatePath("/settings");
  return null;
});

export const setAccountOff = adminAction(account.extend({ off: z.boolean() }), async ({ id, off }, { session, toast }) => {
  notYourself(id, session.userId);
  await prisma.user.update({ where: { id }, data: { disabledAt: off ? new Date() : null } });
  revalidatePath("/settings");
  toast(off ? "Turned off. They're signed out and can't sign in." : "Turned on again.");
  return null;
});

export const setAccountAdmin = adminAction(account.extend({ admin: z.boolean() }), async ({ id, admin }, { session }) => {
  notYourself(id, session.userId);
  await prisma.user.update({ where: { id }, data: { admin } });
  revalidatePath("/settings");
  return null;
});

export const deleteAccountOf = adminAction(account, async ({ id }, { session, toast }) => {
  notYourself(id, session.userId);
  await removeAccount(id);
  revalidatePath("/settings");
  toast("Account deleted, with everything in it.");
  return null;
});

/** A link to pass on to someone who can't get the reset mail. */
export const passwordLink = adminAction(account, async ({ id }) => ({ link: await resetLink(id) }));
