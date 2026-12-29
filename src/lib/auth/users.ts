import "server-only";

import { z } from "zod";

import { Prisma } from "@/generated/prisma/client";
import { runAs } from "@/lib/current-user";
import { prisma } from "@/lib/prisma";
import { DEFAULT_PROFILE_NAME } from "@/lib/profiles";

import { hashPassword } from "./password-hash";

// The accounts. A person signs in with their email and password; the first
// account runs the copy (admin).

export const emailSchema = z.string().trim().toLowerCase().pipe(z.email("Enter your email address.").max(254));

/** Whether anyone can sign in yet. Until then there's only the first-run page. */
export async function hasAccounts(): Promise<boolean> {
  return (await prisma.user.count({ where: { passwordHash: { not: "" } } })) > 0;
}

export const userByEmail = (email: string) => prisma.user.findUnique({ where: { email: email.trim().toLowerCase() } });

export class EmailTaken extends Error {
  override name = "EmailTaken";
}

/** Makes an account, with one empty profile. Throws EmailTaken when the email has one already. */
export async function createUser({ email, password, admin = false }: { email: string; password: string; admin?: boolean }, tx: Prisma.TransactionClient = prisma) {
  try {
    const user = await tx.user.create({ data: { email, passwordHash: await hashPassword(password), admin } });
    await runAs(user.id, () => tx.profile.create({ data: { name: DEFAULT_PROFILE_NAME } }));
    return user;
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") throw new EmailTaken();
    throw error;
  }
}

/**
 * The first account: the admin. On a copy from before accounts it's the owner's
 * row, which holds everything they entered; null when someone already has one.
 */
export async function createFirstUser(email: string, password: string) {
  return prisma.$transaction(async (tx) => {
    // One first account, however many submit at once.
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(621746004::bigint)::text`;
    if ((await tx.user.count({ where: { passwordHash: { not: "" } } })) > 0) return null;
    const owner = await tx.user.findFirst({ where: { admin: true, passwordHash: "" } });
    if (!owner) return createUser({ email, password, admin: true }, tx);
    return tx.user.update({ where: { id: owner.id }, data: { email, passwordHash: await hashPassword(password) } });
  });
}
