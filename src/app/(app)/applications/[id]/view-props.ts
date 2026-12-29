import { DocumentKind, type ApplicationStatus, type DateFormat, type PaperSize, type Tone } from "@/generated/prisma/enums";
import type { Match, Requirement, Unit } from "@/lib/application-data";
import type { ApplicationFlag } from "@/lib/application-flag";
import type { HistoryEntry } from "@/lib/application-history";
import type { MessageDraft } from "@/lib/message-draft";
import type { ActivityEntry } from "@/lib/activity";
import type { DocumentData } from "@/lib/application-documents";
import type { DocumentsToWrite } from "@/lib/settings";
import type { FactItem, ProfileData } from "@/lib/profile";
import type { RefineSuggestions } from "@/lib/refine-suggestions";
import type { SectionLayout } from "@/lib/resume-sections";
import type { ThemeData } from "@/lib/themes";
import type { AnswerItem } from "@/lib/answers";
import type { AppliedBefore } from "@/lib/applied-before";
import type { EmployerFindings } from "@/lib/safety/employer";
import type { Journey } from "@/lib/journey";

import type { InterviewView } from "./interview-panel";
import type { OfferView } from "./offer-panel";
import type { Attachments } from "./email-tab";
import type { PostingData } from "./posting-tab";
import type { ChatEntry } from "./latest-reply";
import type { ApplyByDay } from "./apply-helpers";
import type { Tab } from "./tabs";

export type ApplicationViewProps = {
  application: {
    id: string;
    title: string;
    role: string;
    company: string;
    /** The posted salary, for the offer's range bar (E30-7). */
    salary?: string;
    location: string;
    status: ApplicationStatus;
    tone: Tone;
    /** The documents' language, e.g. "English". */
    language: string;
    followThemeLayout: boolean;
    /** The Photo switch (#224); null follows the profile's "Show on resumes". */
    showPhoto: boolean | null;
    archived: boolean;
    /** A job agent draft not approved yet (#195): it isn't in Applications. */
    awaitingReview?: boolean;
    /** The next interview, while in Interview (E9-9). */
    nextInterviewAt: Date | null;
  };
  /** The browser's time zone as it last told the server, for the interview's time. */
  timeZone?: string;
  /** hunt: how far it got and when, across the top. */
  journey?: Journey | null;
  /** hunt: it went out, so a reply or a follow-up can be logged by hand. */
  wasSent?: boolean;
  /** What it needs next (E27-2), in the breadcrumb (E30-2). */
  flag?: ApplicationFlag | null;
  posting: PostingData;
  /** How the profile matches the posting (NEW-4), when it was read. */
  match: Match | null;
  /** The posting's requirements, in the same order as the match's items. */
  requirements: Requirement[];
  /** What the user tells the AI for this application (APP-15). */
  facts: FactItem[];
  /** Requirements the user said they don't have (E30-5). */
  knownGaps?: string[];
  /** Its interview rounds (E30-6). */
  interviews?: InterviewView[];
  /** "Getting ready" being written, e.g. since before a reload. */
  preparing?: string | null;
  /** The offer (E30-7), once there is one. */
  offer?: OfferView | null;
  /** A follow-up or answer to the offer drafted on a click, waiting to be sent (E30-7, E30-8), and its drafting. */
  messageDraft?: MessageDraft | null;
  writingMessage?: string | null;
  /** Work a button elsewhere asked for on its click (U3): "prepare", or "follow-up". */
  start?: "prepare" | "follow-up" | null;
  /** The roles in its profile, for a gap's "Where you used it" (E30-5). */
  roles?: { id: string; label: string }[];
  /** Notes and status changes, newest first (E8-9). */
  activity: ActivityEntry[];
  meta: string[];
  resume: DocumentData | null;
  letter: DocumentData | null;
  /** Every theme, for the Theme menu (#226), and which is the base theme. */
  themes: ThemeData[];
  baseThemeId: string;
  /** The resume's sections: their order and which are off (#297). */
  sections: SectionLayout;
  /** It has its own order, rather than following the base resume's. */
  ownSections: boolean;
  /** It was sent, so changes to the profile no longer reach it (#299). */
  sent: boolean;
  /** "Update from profile" would change what the resume shows (#301). */
  canUpdate: boolean;
  /** The sections the profile has content for, and their names, for the Sections menu. */
  baseSections: { key: string; name: string }[];
  /** The email to send the application with (Email tab), once it's written. */
  email: Unit[] | null;
  /** The email being written, e.g. since before a reload. */
  writingEmail: string | null;
  /** A resume or letter it was created without, being written (#367), or the letter written again (E30-9), e.g. since before a reload. */
  writingDocuments?: { resume: string | null; letter: string | null };
  /** New application writing its documents on the server (E31-5), e.g. since before a reload. */
  writingApplication?: { jobId: string; write: DocumentsToWrite } | null;
  /** How many versions each document has, for "History · v3" (E30-9). */
  versions?: Partial<Record<DocumentKind, number>>;
  /** The PDFs to attach to the email. */
  attachments: Attachments;
  profile: ProfileData;
  paper: PaperSize;
  dateFormat: DateFormat;
  /** Settings → "Include references", when the posting asks for them (SET-9). */
  includeReferences: boolean;
  /** The date on the letter, at UTC midnight. */
  letterDate: Date;
  /** "Check again" running (E30-1), e.g. since before a reload. */
  checkingRequirements?: string | null;
  initialTab: Tab;
  /** Whether an AI provider is set up; without one, the AI buttons point to Settings. */
  aiReady: boolean;
  /** hunt: what "Check this employer" found for the company in the last month, if it was looked up. */
  employerCheck?: EmployerFindings | null;
  /** hunt: less typing in Ready to send: the day to apply by, the saved answers for forms, and what was already sent to this company. */
  applyHelp?: { deadline: ApplyByDay; answers: AnswerItem[]; before: AppliedBefore[] };
  /** Units being rewritten in the background (E8-4), e.g. since before a reload. */
  rewriting: { jobId: string; document: DocumentKind; unitId: string }[];
  /** Every change across the documents, and the questions answered, newest first (E30-11). */
  history?: HistoryEntry[];
  /** The Refine with AI conversation (E8-5), oldest first. */
  messages: ChatEntry[];
  /** A reply still being written, e.g. since before a reload. */
  refining: string | null;
  suggestions: RefineSuggestions;
};

/**
 * An application's page below the sidebar: the header with its tabs, the
 * active tab's document on the canvas, and the right column, which moves
 * below the document on narrow windows. The tab is kept in the URL.
 */
