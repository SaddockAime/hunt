"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";

import { PageHeader } from "@/components/page-header";
import { toast, toastResult } from "@/components/toast";
import { Button, buttonClassName } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import type { AiProvider } from "@/generated/prisma/enums";
import { useJob } from "@/hooks/use-job";
import { providerOption } from "@/lib/ai/provider-options";
import { apiJson } from "@/lib/api-fetch";
import { callAction } from "@/lib/call-action";
import { retry } from "@/lib/jobs/actions";
import type { ImportProfileResult } from "@/lib/jobs/import-profile";
import { messages } from "@/lib/messages";
import { IMPORT_PROFILE_STEPS, type ImportedProfile, type ImportMode } from "@/lib/profile-import";

import { JobProgress, jobStep } from "../../new/job-progress";
import { applyProfileImport, discardProfileImport } from "../actions";
import { levelRange } from "@/lib/profile-levels";
import { LevelsPicker, type LevelChoice } from "../levels-field";
import { ImportPreview } from "./import-preview";

/**
 * Import a profile from a resume file (E4-10): choose a PDF, Word or Markdown file, wait
 * while the AI sorts its text, then look at everything it found and merge it
 * into the profile or replace the profile with it. Nothing goes into the
 * profile before; the reading is deleted once it's used or set aside.
 */
export function ProfileImport({
  profileId,
  profileName,
  needsLevels = false,
  aiReady,
  provider,
  initialJobId,
  keptFor,
  inGuide = false,
}: {
  /** The profile it goes into (E24-1), and its name when there's more than one to choose from (E24-2). */
  profileId: string;
  profileName?: string;
  /** Whether it has no levels yet (E24-3): the reading's guess is shown to confirm, and taken. */
  needsLevels?: boolean;
  aiReady: boolean;
  provider: AiProvider;
  initialJobId: string | null;
  /** How long an unused reading is kept (Settings → Data and backups), e.g. "24 hours". */
  keptFor: string;
  /** Inside the setup guide (E21-6): no page header, and on to the guide's last step once it's in. */
  inGuide?: boolean;
}) {
  const router = useRouter();
  const [jobId, setJobId] = useState(initialJobId);
  const [revision, setRevision] = useState(0);
  const [file, setFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [applying, setApplying] = useState(false);
  const [confirmReplace, setConfirmReplace] = useState(false);
  const [chosenLevels, setLevels] = useState<LevelChoice | null>(null);
  const job = useJob<ImportProfileResult>(jobId, revision);
  // What was fixed or removed in the preview; null while it's as read.
  const [edited, setEdited] = useState<ImportedProfile | null>(null);
  // The reading's guess fills the picker (E24-3) until the user changes it.
  const guessed = job?.status === "DONE" ? job.result?.profile.levels : null;
  const levels: LevelChoice = chosenLevels ?? guessed ?? { from: "", to: "" };
  const fileId = useId();

  const phase = !jobId ? "choose" : job?.status === "DONE" && job.result ? "preview" : "reading";

  // E11-3: each phase replaces the last one's controls, so focus goes to its heading.
  const area = useRef<HTMLDivElement>(null);
  const shownPhase = useRef(phase);
  useEffect(() => {
    if (shownPhase.current === phase) return;
    shownPhase.current = phase;
    area.current?.querySelector<HTMLElement>("h2[tabindex], input[type=file]")?.focus();
  }, [phase]);

  const follow = (id: string | null) => {
    setJobId(id);
    setEdited(null);
    const here = inGuide ? "/welcome?step=profile" : `/profile/import?profile=${profileId}`;
    router.replace(id ? `${here}&job=${id}` : here);
  };

  // "Choose another file": the reading goes, with the resume's text.
  const startOver = () => {
    if (jobId) void discardProfileImport({ jobId });
    follow(null);
  };

  async function read() {
    if (!file) return toast("Choose your resume file first.");
    setUploading(true);
    try {
      const result = await apiJson<{ jobId?: string }>("/api/profile/import", {
        method: "POST",
        body: file,
        headers: { "content-type": file.type || "application/octet-stream" },
      });
      if (!result.ok) return toast(result.error, { error: true });
      if (!result.data.jobId) return toast(messages.unexpected, { error: true });
      follow(result.data.jobId);
    } finally {
      setUploading(false);
    }
  }

  async function apply(mode: ImportMode) {
    if (!jobId) return;
    const range = levelRange(levels.from, levels.to);
    if (needsLevels && !range) return void toast("Choose the levels this profile is for.");
    setApplying(true);
    const result = toastResult(
      await callAction(() => applyProfileImport({ profileId, jobId, mode, ...(edited ? { profile: edited } : {}), ...(needsLevels && range ? { levels: range } : {}) })).finally(() => setApplying(false)),
    );
    // hunt: the guide goes on from the profile to where to look for jobs.
    if (result.ok) router.push(inGuide ? "/welcome?step=jobs" : `/profile?profile=${profileId}`);
  }

  return (
    <>
      {!inGuide && (
        <PageHeader
          breadcrumb={[{ label: "Profile", href: `/profile?profile=${profileId}` }, { label: "Import from a resume" }]}
          title="Import from a resume"
          description={`${profileName ? `Fill “${profileName}” from a resume you already have.` : "Start your profile from a resume you already have."} Nothing goes into your profile until you've seen what was found. The file's text is deleted once you've chosen, or after ${keptFor} if you don't.`}
          actions={
            <Link href={`/profile?profile=${profileId}`} className={buttonClassName("secondary")}>
              Back to your profile
            </Link>
          }
        />
      )}
      <div ref={area} className={inGuide ? "flex flex-col gap-6" : "flex max-w-[816px] flex-col gap-6 px-4 md:px-10 pb-20"}>
        {phase === "choose" && (
          <Card className="flex flex-col items-start gap-5">
            {!aiReady && (
              <p role="note" className="rounded-card border border-line bg-card px-4 py-3 text-meta text-muted">
                hunt reads the CV by its headings and dates, without AI. It reads a plain, one-column CV best: check what it found before you add
                it. An AI reads designed ones better, with a key in{" "}
                <Link href="/settings?section=ai" className="font-medium text-ink underline underline-offset-2">
                  Settings → AI key
                </Link>
                .
              </p>
            )}
            {aiReady && (
              <p role="note" className="rounded-card bg-warning-surface px-4 py-3 text-meta text-warning">
                The resume&apos;s text, contact details included, is sent to {providerOption(provider).vendor ?? "your AI server"} to sort
                it into your profile.
              </p>
            )}
            <div className="flex flex-col gap-2">
              <label htmlFor={fileId} className="text-label text-muted">
                Your resume, as PDF, Word (.docx) or Markdown (.md)
              </label>
              <input
                id={fileId}
                type="file"
                accept=".pdf,.docx,.md,.markdown,.txt,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/markdown,text/plain"
                onChange={(event) => setFile(event.target.files?.[0] ?? null)}
                className="text-sm file:mr-3 file:rounded-control file:border file:border-line-control file:bg-input file:px-3 file:py-2 file:text-sm file:text-ink hover:file:border-line-strong"
              />
            </div>
            <Button aria-disabled={!file || uploading || undefined} onClick={() => void (!uploading ? read() : undefined)}>
              {uploading ? "Sending…" : "Read my resume →"}
            </Button>
          </Card>
        )}

        {phase === "reading" && (
          <JobProgress
            title="Reading your resume…"
            steps={IMPORT_PROFILE_STEPS}
            current={jobStep(IMPORT_PROFILE_STEPS, job)}
            error={job?.status === "FAILED" ? job.error : null}
            onRetry={() => void retry({ id: jobId! }).then((result) => toastResult(result).ok && setRevision((count) => count + 1))}
            onBack={startOver}
            backLabel="← Choose another file"
          />
        )}

        {phase === "preview" && job?.result && (
          <>
            <ImportPreview profile={edited ?? job.result.profile} onChange={setEdited} />
            {needsLevels && (
              <Card className="flex flex-col gap-3">
                <h3 className="text-[15px] font-medium">The levels this profile is for</h3>
                <p className="text-meta text-pretty text-muted">
                  {job.result.profile.levels ? "Guessed from the roles in the resume. Change them if they're off." : "The resume has no roles to guess them from: choose them."}
                </p>
                <LevelsPicker value={levels} onChange={setLevels} />
              </Card>
            )}
            <Card className="flex flex-col gap-4">
              <p className="text-sm text-muted">
                <strong className="font-medium text-ink">Merge</strong> adds all this to your profile; where your profile already has the same
                detail, role, degree or reference, what the resume says wins. <strong className="font-medium text-ink">Replace</strong> clears your
                profile first.
              </p>
              <div className="flex flex-wrap items-center gap-3">
                <Button aria-disabled={applying || undefined} onClick={() => void (applying ? undefined : apply("merge"))}>
                  Merge into my profile
                </Button>
                <Button variant="secondary" aria-disabled={applying || undefined} onClick={() => setConfirmReplace(true)}>
                  Replace my profile…
                </Button>
                <Button variant="text" onClick={startOver}>
                  Choose another file
                </Button>
              </div>
            </Card>
            <ConfirmDialog
              open={confirmReplace}
              onOpenChange={setConfirmReplace}
              title="Replace your profile?"
              description="This profile's headline, summary, skills, roles, projects, education, certifications, publications and references are removed first; then it holds what was read from the resume. The basics and languages your profiles share take what the resume says and keep the rest. Sections you made and your facts stay. Your applications and their documents stay as they are."
              confirmLabel="Replace my profile"
              onConfirm={() => void apply("replace")}
            />
          </>
        )}
      </div>
    </>
  );
}
