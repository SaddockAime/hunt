import "server-only";

import { applyHow, type ApplyHow } from "@/lib/apply-way";
import { AgentCandidateStatus, ApplicationStatus, DocumentKind } from "@/generated/prisma/enums";
import type { AnswerItem } from "@/lib/answers";
import { loadFilledAnswers } from "@/lib/answers-data";
import { matchSchema, matchScore, unitsSchema } from "@/lib/application-data";
import { calendarDay, readJson } from "@/lib/application-documents";
import { emailParts, type EmailParts } from "@/lib/application-email";
import { applicationFlag } from "@/lib/application-flag";
import { loadAppliedBefore, type AppliedBefore } from "@/lib/applied-before";
import { formatShortDate } from "@/lib/dates";
import { companyKey } from "@/lib/dedupe";
import { documentLabels } from "@/lib/document-labels";
import { resolveFileName } from "@/lib/file-name";
import { defaultFrame, letterText, withFrame } from "@/lib/letter-frame";
import { prisma } from "@/lib/prisma";
import type { Basics } from "@/lib/profile";
import { loadProfile } from "@/lib/profile-data";
import { loadEmployerChecks, type EmployerFindings } from "@/lib/safety/employer";
import { checkPosting, type SafetyCheck } from "@/lib/safety/rules";
import { loadSettings } from "@/lib/settings-data";
import { userTimeZone } from "@/lib/time-zone";
import { signOffFor } from "@/lib/writing/packs";
import { TRACKED } from "@/lib/tracked-only";

// hunt: "To apply" (/apply). Every draft the user has approved and that has
// its documents, the soonest closing date first, to send one after another
// without opening each application; and above them the job agent's drafts
// still waiting for a yes. hunt sends none of them: the user applies on the
// employer's page and says so here.

/** A draft ready to go out, with what its turn in the session needs. */
export type ApplyItem = {
  id: string;
  company: string;
  role: string;
  location: string;
  /** "Apply by Thu 19 Nov · 3 days"; null without a closing date. */
  deadline: string | null;
  /** Closes within a week, or has passed. */
  deadlineSoon: boolean;
  /** The day itself, "2026-11-19", to set right in the session; null without one. */
  deadlineDay: string | null;
  /** What was already sent to the same company, newest first. */
  before: AppliedBefore[];
  /** The saved link to the posting, or "". */
  postingUrl: string;
  /** hunt: how the posting asks for applications (apply-way.ts), so the session leads with that. */
  apply: ApplyHow;
  /** The posting's text, for the employer check. */
  description: string;
  hasResume: boolean;
  hasLetter: boolean;
  /** The letter from its greeting to the name, for a form's text box; "" without a letter. */
  letter: string;
  /** The email to send it with, once it's written on the Email tab; null before. */
  email: EmailParts | null;
  /** The PDFs' file names, as they download and as a sent email attaches them; null without that document. */
  files: { resume: string | null; letter: string | null };
  /** Requirements covered, when the posting was read. */
  fit: { hit: number; total: number } | null;
  /** What the safety check found in the posting; null without its text. */
  safety: SafetyCheck | null;
  /** What "Check this employer" found in the last month, if it was looked up. */
  employer: EmployerFindings | null;
  /** The basics of the profile it was made from, to copy into the form. */
  basics: Basics;
  /** "3 Oct", when the user approved the job agent's draft; null for one they made themselves. */
  approvedOn: string | null;
};

/** A job agent draft the user hasn't approved yet. */
type ApplyWaiting = { candidateId: string; applicationId: string; company: string; role: string; safety: SafetyCheck | null; draftedOn: string };

export type ApplyQueue = {
  /** The saved answers for forms, the same for every draft. */
  answers: AnswerItem[];
  ready: ApplyItem[];
  waiting: ApplyWaiting[];
  /** Approved drafts left out because they have no resume or letter yet. */
  unwritten: number;
};

const READY = { ...TRACKED, status: ApplicationStatus.DRAFT, archivedAt: null, awaitingReview: false } as const;
const WRITTEN = { documents: { some: { kind: { in: [DocumentKind.RESUME, DocumentKind.COVER_LETTER] } } } };

/** How many drafts wait to be sent, for the sidebar. */
export async function countApplyQueue(): Promise<number> {
  return prisma.application.count({ where: { ...READY, ...WRITTEN } });
}

const roleOf = (application: { role: string; title: string }) => application.role.trim() || application.title.trim() || "Untitled application";

const safetyOf = (application: { title: string; company: string; postingText: string; postingUrl: string }): SafetyCheck | null =>
  application.postingText.trim() ? checkPosting({ title: application.title, company: application.company, description: application.postingText, url: application.postingUrl }) : null;

export async function loadApplyQueue(now = new Date()): Promise<ApplyQueue> {
  const [rows, drafts, unwritten, settings, timeZone] = await Promise.all([
    prisma.application.findMany({
      where: { ...READY, ...WRITTEN },
      select: {
        id: true,
        title: true,
        company: true,
        role: true,
        location: true,
        deadline: true,
        postingUrl: true,
        applyUrl: true,
        applyWay: true,
        applyEmail: true,
        postingText: true,
        match: true,
        tone: true,
        language: true,
        profileId: true,
        createdAt: true,
        updatedAt: true,
        documents: { where: { kind: { in: [DocumentKind.RESUME, DocumentKind.COVER_LETTER, DocumentKind.EMAIL] } }, select: { kind: true, units: true } },
        record: { where: { kind: "APPROVED" }, orderBy: { at: "desc" }, take: 1, select: { at: true } },
      },
    }),
    prisma.agentCandidate.findMany({
      where: { status: AgentCandidateStatus.DRAFTED, application: { awaitingReview: true, archivedAt: null } },
      orderBy: { createdAt: "desc" },
      select: { id: true, application: { select: { id: true, title: true, company: true, role: true, postingText: true, postingUrl: true, createdAt: true } } },
    }),
    prisma.application.count({ where: { ...READY, NOT: WRITTEN } }),
    loadSettings(),
    userTimeZone(),
  ]);

  const profileIds = [...new Set(rows.map((row) => row.profileId))];
  const [profiles, employers, before, answers] = await Promise.all([
    Promise.all(profileIds.map(async (id) => [id, (await loadProfile(id)).basics] as const)),
    loadEmployerChecks(rows.map((row) => row.company), now),
    loadAppliedBefore(rows.map((row) => row.company)),
    loadFilledAnswers(),
  ]);
  const basicsOf = new Map(profiles);

  const ready = rows
    // The soonest closing date first; then the newest, while its posting is likeliest still open.
    .sort((a, b) => (a.deadline?.getTime() ?? Infinity) - (b.deadline?.getTime() ?? Infinity) || b.createdAt.getTime() - a.createdAt.getTime())
    .map((row): ApplyItem => {
      const basics = basicsOf.get(row.profileId)!;
      const flag = applicationFlag({ status: ApplicationStatus.DRAFT, deadline: row.deadline, sentAt: null, lastStatusChange: null, updatedAt: row.updatedAt, nextInterviewAt: null }, { now, quietDays: settings.quietDays, timeZone });
      const match = readJson(matchSchema, row.match);
      const letterUnits = readJson(unitsSchema, row.documents.find((document) => document.kind === DocumentKind.COVER_LETTER)?.units);
      const emailUnits = readJson(unitsSchema, row.documents.find((document) => document.kind === DocumentKind.EMAIL)?.units);
      const hasResume = row.documents.some((document) => document.kind === DocumentKind.RESUME);
      const fileName = (doc: "RESUME" | "COVER_LETTER") => resolveFileName(settings.fileNamePattern, { name: basics.name, company: row.company, role: row.role, doc, date: now });
      const frame = defaultFrame({ basics, company: row.company, location: row.location, date: calendarDay(now), dateFormat: settings.dateFormat, labels: documentLabels(row.language) });
      return {
        id: row.id,
        company: row.company.trim(),
        role: roleOf(row),
        location: row.location.trim(),
        deadline: flag?.text ?? null,
        deadlineSoon: flag?.soon ?? false,
        deadlineDay: row.deadline?.toISOString().slice(0, 10) ?? null,
        before: before.get(companyKey(row.company)) ?? [],
        postingUrl: /^https?:\/\//i.test(row.postingUrl) ? row.postingUrl : "",
        apply: applyHow({ postingText: row.postingText, postingUrl: row.postingUrl, applyUrl: row.applyUrl, applyWay: row.applyWay, applyEmail: row.applyEmail }),
        description: row.postingText,
        hasResume,
        hasLetter: letterUnits !== null,
        letter: letterUnits ? letterText(withFrame(letterUnits, frame), signOffFor(row.language || null, row.tone)) : "",
        email: emailUnits ? emailParts(emailUnits) : null,
        files: { resume: hasResume ? fileName("RESUME") : null, letter: letterUnits ? fileName("COVER_LETTER") : null },
        fit: match && match.items.length > 0 ? matchScore(match) : null,
        safety: safetyOf(row),
        employer: employers.get(companyKey(row.company)) ?? null,
        basics,
        approvedOn: row.record[0] ? formatShortDate(row.record[0].at, now) : null,
      };
    });

  return {
    answers,
    ready,
    waiting: drafts.flatMap(({ id, application }) =>
      application ? [{ candidateId: id, applicationId: application.id, company: application.company.trim(), role: roleOf(application), safety: safetyOf(application), draftedOn: formatShortDate(application.createdAt, now) }] : [],
    ),
    unwritten,
  };
}
