import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { isAiConfigured } from "@/lib/ai/config";
import { editsSchema, matchSchema } from "@/lib/application-data";
import { loadHistory } from "@/lib/application-history-data";
import { loadApplication, loadDocuments, readJson } from "@/lib/application-documents";
import { refineJobKey } from "@/lib/jobs/refine";
import { regenerateUnitJob, unitJobKey } from "@/lib/jobs/regenerate-unit";
import { findUnfinishedJobs } from "@/lib/jobs/runner";
import { writeApplicationJob, writeApplicationJobKey } from "@/lib/jobs/write-application";
import { writeDocumentJobKey } from "@/lib/jobs/write-document";
import { anyChannelFor } from "@/lib/notifications/notify";
import { profileUpdate } from "@/lib/profile-update";
import { readFrozenCopy } from "@/lib/frozen-copy";
import { refineSuggestions } from "@/lib/refine-suggestions";
import { resumeContent, sectionsWithContent } from "@/lib/resume-content";
import { sectionName } from "@/lib/resume-sections";
import { loadThemes } from "@/lib/theme-data";

import { ApplicationView } from "../../applications/[id]/application-view";
import { tabFrom } from "../../applications/[id]/tabs";

export async function generateMetadata({ params }: PageProps<"/documents/[id]">): Promise<Metadata> {
  const { id } = await params;
  const application = await loadApplication(id);
  return { title: application.title.trim() || "Documents" };
}

/**
 * One set of documents: the resume and cover letter, with the same tools as an
 * application's (editing, the chat, versions, themes, PDF), and none of what
 * belongs to applying. An application's id goes to its own page.
 */
export default async function DocumentSetPage({ params, searchParams }: PageProps<"/documents/[id]">) {
  const [{ id }, { tab }] = await Promise.all([params, searchParams]);
  const { application, profile, liveProfile, sent, settings, baseThemeId, extracted, resume, letter, includeReferences, sections, ownSections, letterDate } = await loadDocuments(id);
  if (!application.documentsOnly) redirect(`/applications/${id}${tab === "letter" ? "?tab=letter" : ""}`);

  const [aiReady, unitJobs, refineJobs, resumeJobs, letterJobs, writingJobs, themes] = await Promise.all([
    isAiConfigured(),
    findUnfinishedJobs(unitJobKey(id)),
    findUnfinishedJobs(refineJobKey(id)),
    findUnfinishedJobs(writeDocumentJobKey(id, "RESUME")),
    findUnfinishedJobs(writeDocumentJobKey(id, "COVER_LETTER")),
    findUnfinishedJobs(writeApplicationJobKey(id)),
    loadThemes(),
  ]);
  const last = writingJobs.at(-1);
  const writingInput = last ? writeApplicationJob.input.safeParse(last.input) : null;
  const writing = last && writingInput?.success ? { id: last.id, write: writingInput.data.write } : null;
  const notifies = writing ? await anyChannelFor("documents.written") : false;
  const history = await loadHistory(id, application.messages);
  const match = readJson(matchSchema, application.match);
  const requirements = extracted?.requirements ?? [];
  const messages = application.messages
    .map((message, index) => ({
      id: message.id,
      role: message.role,
      text: message.text,
      targetUnit: message.targetUnit,
      // Written in code when the set was made.
      opening: index === 0 && message.role === "AI" && !message.writtenWith,
      canUndo: message.role === "AI" && (readJson(editsSchema, message.edits)?.length ?? 0) > 0,
      undone: message.undone,
      at: message.createdAt.toISOString(),
    }))
    .filter((message) => settings.showDiff || !message.opening);
  const rewriting = unitJobs.flatMap((job) => {
    const input = regenerateUnitJob.input.safeParse(job.input);
    return input.success ? [{ jobId: job.id, document: input.data.document, unitId: input.data.unitId }] : [];
  });
  const { title, role, company, location, status, tone, language, followThemeLayout, showPhoto } = application;

  return (
    <ApplicationView
      documentsOnly
      application={{ id, title, role, company, salary: application.salary, location, status, tone, language, followThemeLayout, showPhoto, archived: false, nextInterviewAt: null }}
      posting={{ text: application.postingText, url: /^https?:\/\//i.test(application.postingUrl) ? application.postingUrl : "", pasted: "", apply: undefined }}
      match={match}
      requirements={requirements}
      facts={application.facts}
      activity={[]}
      meta={[]}
      resume={resume}
      letter={letter}
      themes={themes}
      baseThemeId={baseThemeId}
      email={null}
      writingEmail={null}
      writingDocuments={{ resume: resumeJobs.at(-1)?.id ?? null, letter: letterJobs.at(-1)?.id ?? null }}
      writingApplication={writing && { jobId: writing.id, write: writing.write, notifies }}
      versions={Object.fromEntries(application.documents.map((document) => [document.kind, document._count.versions]))}
      attachments={{ resume: null, letter: null }}
      profile={profile}
      paper={settings.paper}
      dateFormat={settings.dateFormat}
      includeReferences={includeReferences}
      sections={sections}
      ownSections={ownSections}
      sent={sent}
      canUpdate={
        resume !== null &&
        profileUpdate({
          copy: readFrozenCopy(application.frozen)?.profile ?? null,
          live: liveProfile,
          units: resume.units,
          trimmed: resume.trimmed ?? null,
          language: application.language,
          includeReferences,
        }).changed
      }
      baseSections={sectionsWithContent(resumeContent(liveProfile, { includeReferences: true })).map((key) => ({ key, name: sectionName(key, liveProfile.customSections) }))}
      letterDate={letterDate}
      initialTab={tabFrom(tab) === "letter" ? "letter" : "resume"}
      aiReady={aiReady}
      rewriting={rewriting}
      messages={messages}
      history={history}
      refining={refineJobs.at(-1)?.id ?? null}
      suggestions={refineSuggestions({ match, requirements, tone, hasSummary: Boolean(resume?.units.some((unit) => unit.id === "summary" && unit.text.trim())) })}
    />
  );
}
