import "server-only";

import { createHash, randomBytes } from "node:crypto";

import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { canSendMail, publicUrl, sendMail } from "@/lib/server-mail";

import { hashPassword } from "./password-hash";

const RESET_MINUTES = 60;

const hashOf = (token: string) => createHash("sha256").update(token).digest("hex");

/** A link that chooses a new password for the account, once, within an hour. */
export async function resetLink(userId: string): Promise<string> {
  const token = randomBytes(32).toString("base64url");
  await prisma.passwordReset.deleteMany({ where: { OR: [{ userId }, { expiresAt: { lt: new Date() } }] } });
  await prisma.passwordReset.create({ data: { tokenHash: hashOf(token), userId, expiresAt: new Date(Date.now() + RESET_MINUTES * 60_000) } });
  return `${publicUrl()}/reset-password?token=${token}`;
}

/**
 * Sends the account's reset link. Without a mail account it goes to the log,
 * where only whoever runs hunt can read it. Says nothing about whether the
 * email has an account.
 */
export async function sendResetLink(email: string): Promise<void> {
  const user = await prisma.user.findUnique({ where: { email } });
  if (!user || user.disabledAt) return;
  // One mail every two minutes, so the form can't be used to fill someone's inbox.
  const recent = new Date(Date.now() + (RESET_MINUTES - 2) * 60_000);
  if ((await prisma.passwordReset.count({ where: { userId: user.id, expiresAt: { gt: recent } } })) > 0) return;
  const link = await resetLink(user.id);
  if (canSendMail()) {
    await sendMail({ to: user.email, subject: "Choose a new hunt password", text: `Choose a new password here, within ${RESET_MINUTES} minutes:\n\n${link}\n\nDidn't ask for it? Ignore this mail: nothing changes.\n` });
  } else {
    console.info(`Password reset for ${user.email}: ${link}`);
  }
}

/** The account a link's token is for, or null when it's used up or too old. */
export async function resetAccount(token: string) {
  const reset = await prisma.passwordReset.findUnique({ where: { tokenHash: hashOf(token) }, include: { user: true } });
  return reset && reset.expiresAt > new Date() && !reset.user.disabledAt ? reset.user : null;
}

/**
 * Sets the new password and uses the link up. Two-step sign-in goes too, as
 * whoever lost the password may have lost the phone. Returns the account, or
 * null when the link no longer works.
 */
export async function useResetLink(token: string, password: string) {
  const user = await resetAccount(token);
  if (!user) return null;
  const passwordHash = await hashPassword(password);
  const { count } = await prisma.passwordReset.deleteMany({ where: { tokenHash: hashOf(token) } });
  if (count === 0) return null;
  return prisma.user.update({ where: { id: user.id }, data: { passwordHash, twoStep: Prisma.DbNull } });
}
