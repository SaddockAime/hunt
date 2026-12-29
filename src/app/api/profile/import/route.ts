import { NextResponse } from "next/server";

import { discardProfileImports, importProfileJob } from "@/lib/jobs/import-profile";
import { checkJobRoom, startJob } from "@/lib/jobs/runner";
import { RESUME_MAX_BYTES, RESUME_MESSAGES, resumeText } from "@/lib/resume-text";
import { route } from "@/lib/route";

/**
 * Starts a profile import from a resume file, sent as the request body (E4-10):
 * its text is read here, then a job sorts it into a profile: with the AI, or
 * without one by rules (hunt, #25). Earlier readings
 * are deleted first, so only one resume's text is kept at a time. A route
 * handler, since Server Actions take at most 1 MB.
 */
export const POST = route(async (request) => {
  if (Number(request.headers.get("content-length") ?? 0) > RESUME_MAX_BYTES) {
    return NextResponse.json({ error: RESUME_MESSAGES.tooBig }, { status: 413 });
  }
  const read = await resumeText(new Uint8Array(await request.arrayBuffer()));
  if (!read.ok) return NextResponse.json({ error: read.error }, { status: 400 });
  await checkJobRoom();
  await discardProfileImports();
  const jobId = await startJob(importProfileJob, { resume: read.text }, { key: "profile-import" });
  return NextResponse.json({ jobId });
});
