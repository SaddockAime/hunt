import "server-only";

import { z } from "zod";

import { JobStatus } from "@/generated/prisma/enums";
import { getAiProvider } from "@/lib/ai";
import { isAiConfigured } from "@/lib/ai/config";
import { loadTaskOptions } from "@/lib/ai/task-options";
import { extractProfile } from "@/lib/ai/tasks";
import { IMPORT_PROFILE_STEPS, importedProfileSchema } from "@/lib/profile-import";
import { BASIC_IMPORT_VERSION, readResumeWithoutAi } from "@/lib/profile-import-basic";
import { prisma } from "@/lib/prisma";
import { MAX_RESUME_CHARACTERS } from "@/lib/resume-text";

import { cancelJob, defineJob } from "./runner";

/**
 * Sorts a resume's text into a profile (E4-10, PRO-12). Nothing goes into
 * the profile here: the result waits in the job until the user merges or
 * replaces with it, and the job, with the resume's text, is deleted then.
 */
export const importProfileJob = defineJob({
  type: "import-profile",
  input: z.object({ resume: z.string().trim().min(1).max(MAX_RESUME_CHARACTERS) }),
  result: z.object({ profile: importedProfileSchema, readWith: z.string() }),
  async run({ resume }, { step, signal }) {
    await step(IMPORT_PROFILE_STEPS[0]);
    // hunt (#25): without an AI provider, read by rules on this computer; the preview is where it's checked.
    if (!(await isAiConfigured())) {
      await step(IMPORT_PROFILE_STEPS[1]);
      return { profile: readResumeWithoutAi(resume), readWith: BASIC_IMPORT_VERSION };
    }
    const [provider, options] = await Promise.all([getAiProvider(), loadTaskOptions()]);
    await step(IMPORT_PROFILE_STEPS[1]);
    const { data, promptVersion } = await extractProfile(provider, { resume }, { ...options, signal });
    return { profile: data, readWith: promptVersion };
  },
});

export type ImportProfileResult = z.infer<typeof importProfileJob.result>;

/**
 * Deletes a resume reading, or all of them, with the resume's text and what
 * was read from it; one still under way is stopped first.
 */
export async function discardProfileImports(id?: string): Promise<void> {
  const where = { type: importProfileJob.type, ...(id ? { id } : {}) };
  const unfinished = await prisma.job.findMany({ where: { ...where, status: { in: [JobStatus.QUEUED, JobStatus.RUNNING] } }, select: { id: true } });
  for (const job of unfinished) await cancelJob(job.id);
  await prisma.job.deleteMany({ where });
}
