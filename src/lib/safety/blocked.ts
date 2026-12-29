import "server-only";

import { currentUserId } from "@/lib/current-user";
import type { Prisma } from "@/generated/prisma/client";
import { AgentCandidateStatus } from "@/generated/prisma/enums";
import { companyKey } from "@/lib/dedupe";
import { prisma } from "@/lib/prisma";

// hunt: companies the user never wants to see again. Blocking one dismisses
// its postings in Jobs and the job agent's finds, and whatever a later
// search finds from it arrives dismissed (library.ts) and is skipped by the
// agent (agent/run.ts). Names are matched as companies are everywhere else
// (companyKey): "Acme Ltd" and "ACME" are one.

type Db = Prisma.TransactionClient | typeof prisma;

export type BlockedCompanyView = { id: string; name: string; since: Date };

/** The keys of every blocked company. */
export async function blockedCompanyKeys(db: Db = prisma): Promise<Set<string>> {
  return new Set((await db.blockedCompany.findMany({ select: { companyKey: true } })).map((row) => row.companyKey));
}

export async function listBlockedCompanies(): Promise<BlockedCompanyView[]> {
  const rows = await prisma.blockedCompany.findMany({ orderBy: [{ createdAt: "desc" }, { id: "asc" }] });
  return rows.map((row) => ({ id: row.id, name: row.name, since: row.createdAt }));
}

/**
 * Blocks a company: its open postings are dismissed, its finds leave the
 * agent's queue, and it's remembered. Applications already made stay as they
 * are. Returns how many postings it dismissed, or null when the name is empty.
 */
export async function blockCompany(name: string, now = new Date()): Promise<{ dismissed: number } | null> {
  const key = companyKey(name);
  if (!key) return null;
  return prisma.$transaction(async (tx) => {
    await tx.blockedCompany.upsert({ where: { userId_companyKey: { userId: await currentUserId(), companyKey: key } }, create: { companyKey: key, name: name.trim() }, update: {} });
    const { count } = await tx.posting.updateMany({ where: { matchCompany: key, dismissedAt: null, applicationId: null }, data: { dismissedAt: now, savedAt: null, seenAt: now, archivedAt: null } });
    // The agent's finds from it, without a draft: out of its lists, known still, so they don't come back.
    const candidates = await tx.agentCandidate.findMany({ where: { status: AgentCandidateStatus.SCORED, applicationId: null }, select: { id: true, company: true } });
    const theirs = candidates.filter((candidate) => companyKey(candidate.company) === key).map((candidate) => candidate.id);
    if (theirs.length > 0) await tx.agentCandidate.updateMany({ where: { id: { in: theirs } }, data: { status: AgentCandidateStatus.DISMISSED, skipReason: null } });
    return { dismissed: count };
  });
}

/** Stops blocking a company. What was dismissed stays dismissed: it can be restored from Dismissed in Jobs. */
export async function unblockCompany(id: string): Promise<void> {
  await prisma.blockedCompany.deleteMany({ where: { id } });
}
