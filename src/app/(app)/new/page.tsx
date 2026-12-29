import type { Metadata } from "next";

import { isAiConfigured } from "@/lib/ai/config";
import { DEMO_POSTING } from "@/lib/demo-profile";
import { updatedAgo } from "@/lib/applications-list";
import { postingText } from "@/lib/job-search/search";
import { firstLink, linkOnly } from "@/lib/link-only";
import { startingPoints } from "@/lib/library";
import { bestProfileFor } from "@/lib/posting-scores";
import { prisma } from "@/lib/prisma";
import { listProfiles, openProfileId } from "@/lib/profiles";
import { loadSettings } from "@/lib/settings-data";

import { roleLabel } from "../applications/[id]/meta";
import { NewApplication } from "./new-application";

export const metadata: Metadata = { title: "New application" };

/** Posting → details and match → tailored documents (PRD §6.4). Nothing is created until the last step. */
export default async function NewApplicationPage({ searchParams }: PageProps<"/new">) {
  const { fresh, posting, link, text } = await searchParams;
  // hunt: a link handed to hunt: in the address (Jump to), or from a phone's Share (its address, or text with one in it).
  const fromLink = (typeof link === "string" ? linkOnly(link) : "") || (typeof text === "string" ? firstLink(text) : "");
  const [aiReady, applications, settings, fromFindJobs, profiles, defaultProfileId, points, experience] = await Promise.all([
    isAiConfigured(),
    prisma.application.count({ where: { awaitingReview: false } }),
    loadSettings(),
    // "Start application" on Find jobs (E14-8).
    typeof posting === "string" ? prisma.posting.findUnique({ where: { id: posting } }) : null,
    // Which profile it's made from (E24-6): the one last opened, unless the user picks another.
    listProfiles(),
    openProfileId(),
    // "Or start from one you saved" (E31-2).
    startingPoints(),
    // Each profile's roles, for "Where you used it" on a gap (E30-5).
    prisma.experience.findMany({ orderBy: [{ sort: "asc" }, { id: "asc" }], select: { id: true, profileId: true, company: true, role: true, startYear: true, endYear: true, current: true } }),
  ]);
  const roles: Record<string, { id: string; label: string }[]> = {};
  for (const entry of experience) (roles[entry.profileId] ??= []).push({ id: entry.id, label: roleLabel(entry) });
  // From Jobs, the profile that scored it best starts chosen (M8); the user can change it.
  const best = fromFindJobs ? await bestProfileFor(fromFindJobs) : null;
  return (
    <NewApplication
      aiReady={aiReady}
      defaultTone={settings.defaultTone}
      defaultWrite={settings.documentsToWrite}
      profiles={profiles}
      defaultProfileId={best ?? defaultProfileId}
      fresh={fresh !== undefined}
      fromLink={fromLink}
      fromPosting={
        fromFindJobs
          ? { id: fromFindJobs.id, text: postingText({ ...fromFindJobs, closesAt: fromFindJobs.closesAt?.toISOString().slice(0, 10) }), url: fromFindJobs.url, company: fromFindJobs.company, role: fromFindJobs.title, complete: fromFindJobs.complete }
          : null
      }
      roles={roles}
      docLanguage={settings.docLanguage}
      startFrom={points.map(({ at, ...point }) => ({ ...point, when: `${point.from === "saved" ? "Saved" : "Agent"} · ${updatedAgo(at).toLowerCase()}` }))}
      // A first-run helper: only until the first application exists (E7-1).
      samplePosting={applications === 0 ? DEMO_POSTING : null}
    />
  );
}
