import "server-only";

import { rm } from "node:fs/promises";

import { JobStatus } from "@/generated/prisma/enums";
import { runAs } from "@/lib/current-user";
import { cancelJob } from "@/lib/jobs/runner";
import { downloadsDir } from "@/lib/jobs/zip-pdfs";
import { prisma } from "@/lib/prisma";

/** Removes an account and everything it holds. */
export async function removeAccount(userId: string): Promise<void> {
  // Stopped first, so nothing is still writing for them.
  await runAs(userId, async () => {
    const unfinished = await prisma.job.findMany({ where: { status: { in: [JobStatus.QUEUED, JobStatus.RUNNING] } }, select: { id: true } });
    for (const job of unfinished) await cancelJob(job.id);
    await rm(await downloadsDir(), { recursive: true, force: true });
  });
  // Their rows go with them (the schema's cascades).
  await prisma.user.delete({ where: { id: userId } });
}
