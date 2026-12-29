import "server-only";

import { randomBytes } from "node:crypto";

import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";

// Invite codes: how people make an account while sign-up isn't open to
// everyone (Admin).

export async function createInvite({ note, uses, days }: { note: string; uses: number; days: number | null }) {
  const code = randomBytes(9).toString("base64url");
  return prisma.invite.create({ data: { code, note, usesLeft: uses, expiresAt: days ? new Date(Date.now() + days * 24 * 60 * 60 * 1000) : null } });
}

/** Uses the code once; false when there's no such code, it's used up or it has expired. */
export async function takeInvite(code: string, tx: Prisma.TransactionClient = prisma): Promise<boolean> {
  const { count } = await tx.invite.updateMany({
    where: { code: code.trim(), usesLeft: { gt: 0 }, OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }] },
    data: { usesLeft: { decrement: 1 } },
  });
  return count > 0;
}
