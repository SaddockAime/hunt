import "server-only";

import type { Prisma } from "@/generated/prisma/client";

/** Makes transactions that take the same key wait for each other: a transaction-scoped advisory lock. */
export async function lockForTransaction(tx: Prisma.TransactionClient, key: number): Promise<void> {
  await tx.$queryRaw`SELECT pg_advisory_xact_lock(${key}::bigint)::text`;
}
