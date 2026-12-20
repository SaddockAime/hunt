import "server-only";

import { Prisma } from "@/generated/prisma/client";
import { ApplicationStatus, JobStatus, VersionCause, type Tone } from "@/generated/prisma/enums";
import { ActionError } from "@/lib/action";
import { DocumentKind } from "@/generated/prisma/enums";
import { startJob } from "@/lib/jobs/runner";
import { writeApplicationJob, writeApplicationJobKey } from "@/lib/jobs/write-application";
import { prisma } from "@/lib/prisma";
import { listProfiles, profileIdOr } from "@/lib/profiles";
import { loadSettings } from "@/lib/settings-data";
import type { DOCUMENTS_TO_WRITE } from "@/lib/settings";

// Sets of documents (the Documents screen): a resume and a cover letter made
// for a kind of role, saved in a list, without being an application. A set is
// an Application row with `documentsOnly`, so the same documents, chat,
// versions, themes and PDFs work on it, and the tracker leaves it out
// (src/lib/tracked-only.ts). Nothing here sends anything.

export type NewSet = {
  profileId?: string | null;
  /** The kind of role: "Programme officer, health, Kigali". */
  role: string;
  /** An employer, when the set is for one. */
  company: string;
  /** A posting or a description of the role, pasted; "" for none. */
  description: string;
  /** A checked http(s) link the description came from, or "". */
  link: string;
  tone: Tone;
  /** The documents' language; "" for Settings', else the description's. */
  language: string;
  /** "Anything I should know?": the set's first fact. */
  note: string;
  write: (typeof DOCUMENTS_TO_WRITE)[number];
};

/** What the list shows for each set. */
export type SetRow = {
  id: string;
  title: string;
  role: string;
  company: string;
  profile: string;
  language: string;
  resume: boolean;
  letter: boolean;
  writing: boolean;
  updatedAt: Date;
};

/** The title a set is listed under: the role, with the employer when there is one. */
const titleOf = (role: string, company: string) => [role.trim(), company.trim()].filter(Boolean).join(" · ") || "Untitled";

/**
 * Makes the set and starts writing its documents on the server, so leaving the
 * page loses nothing. With a description, it's read first (as New application
 * reads a posting); without one, the documents are written for the role alone.
 */
export async function createDocumentSet(input: NewSet): Promise<string> {
  const role = input.role.trim();
  const description = input.description.trim();
  if (!role && !description) throw new ActionError("Say what kind of role it's for, or paste a description of it.");
  const profileId = await profileIdOr(input.profileId);
  const settings = await loadSettings();
  const company = input.company.trim();
  const created = await prisma.application.create({
    data: {
      profileId,
      documentsOnly: true,
      title: titleOf(role, company),
      role,
      company,
      postingText: description,
      postingUrl: input.link,
      tone: input.tone,
      // With a description and no language chosen, the description's own is found when it's read.
      language: input.language.trim() || settings.docLanguage || (description ? "" : "English"),
      ...(input.note.trim() ? { facts: { create: { text: input.note.trim() } } } : {}),
    },
    select: { id: true },
  });
  await startJob(writeApplicationJob, { applicationId: created.id, write: input.write }, { key: writeApplicationJobKey(created.id), applicationId: created.id });
  return created.id;
}

/** The saved sets, newest change first, for the list. */
export async function listDocumentSets(): Promise<SetRow[]> {
  const [rows, profiles] = await Promise.all([
    prisma.application.findMany({
      where: { documentsOnly: true },
      orderBy: { updatedAt: "desc" },
      select: { id: true, title: true, role: true, company: true, profileId: true, language: true, updatedAt: true, documents: { select: { kind: true } } },
    }),
    listProfiles(),
  ]);
  const running = await prisma.job.findMany({
    where: { type: writeApplicationJob.type, status: { in: [JobStatus.QUEUED, JobStatus.RUNNING] }, applicationId: { in: rows.map((row) => row.id) } },
    select: { applicationId: true },
  });
  const writing = new Set(running.flatMap((job) => (job.applicationId ? [job.applicationId] : [])));
  const first = profiles[0];
  return rows.map((row) => ({
    id: row.id,
    title: row.title,
    role: row.role,
    company: row.company,
    profile: profiles.length > 1 ? (profiles.find((profile) => profile.id === row.profileId) ?? first)?.name ?? "" : "",
    language: row.language,
    resume: row.documents.some((document) => document.kind === DocumentKind.RESUME),
    letter: row.documents.some((document) => document.kind === DocumentKind.COVER_LETTER),
    writing: writing.has(row.id),
    updatedAt: row.updatedAt,
  }));
}

/**
 * A copy of a set to aim at another kind of role: its details and documents
 * with their themes, and its facts, but not its chat or history. Returns the
 * copy's id.
 */
export async function duplicateDocumentSet(id: string): Promise<string> {
  const source = await prisma.application.findFirst({
    where: { id, documentsOnly: true },
    include: { documents: { where: { kind: { in: [DocumentKind.RESUME, DocumentKind.COVER_LETTER] } } }, facts: true },
  });
  if (!source) throw new ActionError("That set no longer exists.");
  const copy = await prisma.application.create({
    data: {
      profileId: source.profileId,
      documentsOnly: true,
      title: `${source.title} (copy)`,
      role: source.role,
      company: source.company,
      location: source.location,
      mode: source.mode,
      salary: source.salary,
      deadline: source.deadline,
      postingUrl: source.postingUrl,
      postingText: source.postingText,
      extracted: source.extracted ?? Prisma.DbNull,
      extractedWith: source.extractedWith,
      match: source.match ?? Prisma.DbNull,
      matchedWith: source.matchedWith,
      tone: source.tone,
      language: source.language,
      followThemeLayout: source.followThemeLayout,
      showPhoto: source.showPhoto,
      sections: source.sections ?? Prisma.DbNull,
      facts: { create: source.facts.map((fact) => ({ text: fact.text, sort: fact.sort })) },
      documents: {
        create: source.documents.map((document) => ({
          kind: document.kind,
          units: document.units ?? [],
          themeId: document.themeId,
          writtenWith: document.writtenWith,
          trimmed: document.trimmed ?? Prisma.DbNull,
          versions: { create: { units: document.units ?? [], cause: VersionCause.WRITTEN, detail: "Copied from another set" } },
        })),
      },
    },
    select: { id: true },
  });
  return copy.id;
}

/**
 * Makes a set an application: it leaves Documents and starts as a Draft on the
 * board, with its documents as they are. The employer can be given now; the
 * letter was written without one, so it can be written again from the page.
 */
export async function makeSetAnApplication(id: string, details: { company: string }): Promise<string> {
  const company = details.company.trim();
  const current = await prisma.application.findFirst({ where: { id, documentsOnly: true }, select: { role: true, company: true } });
  if (!current) throw new ActionError("That set no longer exists.");
  const name = company || current.company;
  await prisma.application.update({
    where: { id },
    data: { documentsOnly: false, status: ApplicationStatus.DRAFT, company: name, title: titleOf(current.role, name), boardSort: null },
  });
  return id;
}
