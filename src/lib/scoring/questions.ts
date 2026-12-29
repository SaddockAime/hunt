import { citationText } from "@/lib/citation";
import { experienceMonths, factTexts, formatDateRange, formatMonthYear, languageLevelLabel, paidRoles, type CustomSection, type ProfileData } from "@/lib/profile";
import { levelRangeLabel, type LevelRange } from "@/lib/profile-levels";
import { REMOTE_OPEN_TO, WORK_MODES, type Workplace } from "@/lib/profile-workplace";

import type { LevelAnswer, LocationFit, SeniorityFit } from "./factors";

// The six factors as questions, for the AI model and the basic match: a
// score on a scale of levels, a choice, or a yes-or-no, each with a reason.
// Each factor reads its own part of the profile; the requirements read all of it.

/** What a profile is scored with: its sections, the levels it's for and where it wants to work. */
export type ScoringProfile = { data: ProfileData; levels: LevelRange; workplace: Workplace };

/** What's scored of a posting. */
export type ScoringPosting = { title: string; company: string; place: string; remote: boolean | null; salary: string; description: string };

/** A level of a Score: what it means, for the model, and what it says to the user once chosen. */
type Level = { means: string; says: string };
/** A Choice's option, alike. */
type Option = { means: string; says: string };

export const WORK_LEVELS: readonly Level[] = [
  { means: "Unrelated: the candidate's paid work is a different kind of work, in a different field.", says: "Your paid work so far is in a different field." },
  {
    means: "Loosely related: some overlap in tools or field, but the job's main work would be new to the candidate.",
    says: "Your paid work is loosely related: this job's main work would be new to you.",
  },
  { means: "Related: the candidate has done similar work, in another setting or with other tools.", says: "You've done similar work, in another setting or with other tools." },
  { means: "Closely matching: the candidate has done this kind of work before, in a comparable role.", says: "You've done this kind of work before, in a comparable role." },
];

export const EXTRA_LEVELS: readonly Level[] = [
  {
    means: "Nothing in the candidate's projects, volunteering, certifications, publications or other activities relates to the job, or there are none.",
    says: "None of your projects, volunteering, certifications or other activities relate to this job.",
  },
  { means: "Loosely related to the job.", says: "Some of your extra activities are loosely related to this job." },
  { means: "Related: they show skills or interests the job asks for.", says: "Your extra activities show skills or interests this job asks for." },
  {
    means: "Directly relevant: they show the job's main work, or a certification or publication it asks for.",
    says: "Your extra activities show this job's main work, or a credential it asks for.",
  },
];

export const EDUCATION_LEVELS: readonly Level[] = [
  { means: "The posting asks for a degree, level or field of study the candidate's education doesn't meet.", says: "The posting asks for education yours doesn't meet." },
  {
    means: "Partly: the candidate's education is in a related field, or a level below what the posting asks for.",
    says: "Your education partly meets what the posting asks for.",
  },
  {
    means: "The candidate's education meets what the posting asks for, or the posting asks for no particular education.",
    says: "Your education meets what the posting asks for, or it asks for none in particular.",
  },
];

export const SENIORITY_OPTIONS: Record<SeniorityFit, Option> = {
  "far-below": {
    means: "The job's level is two or more steps below the lowest of the candidate's levels, for example an entry-level role for a profile that's Senior to Lead or director.",
    says: "The role is far below the levels this profile is for.",
  },
  below: { means: "The job's level is one step below the lowest of the candidate's levels.", says: "The role is a step below the levels this profile is for." },
  fits: {
    means: "The job's level is within the candidate's levels, or the posting gives no sign of its level.",
    says: "The role's level is within the levels this profile is for.",
  },
  above: { means: "The job's level is one step above the highest of the candidate's levels.", says: "The role is a step above the levels this profile is for." },
  "far-above": {
    means: "The job's level is two or more steps above the highest of the candidate's levels, for example a lead role for a profile that's Entry level to Mid level.",
    says: "The role is far above the levels this profile is for.",
  },
};

export const LOCATION_OPTIONS: Record<LocationFit, Option> = {
  fits: {
    means: "The candidate can work where and how the job is: one of the ways of working they accept, in a place they accept, or remote for employers where they accept.",
    says: "You can work where and how this job is.",
  },
  stretch: {
    means: "Possible, but not quite as the candidate wants: a little beyond their radius, a move they're willing to make, or the posting is unclear about where the job is.",
    says: "Where this job is would take a stretch, or the posting is unclear about it.",
  },
  cannot: {
    means: "The job needs something the candidate doesn't accept: on-site or hybrid somewhere they won't work or move to, remote only for employers in places they don't accept, or a work permit their profile doesn't show.",
    says: "This job is somewhere this profile can't work.",
  },
};

export const REQUIREMENT_KINDS = {
  must: {
    means: "A must-have: something applicants must bring, such as a skill, tool, kind or length of experience, degree, certificate, language or work permit the job requires.",
  },
  nice: { means: "A nice-to-have: something the job would like but doesn't require, for example marked as a plus, a bonus, preferred or ideally." },
  other: { means: "Not asked of applicants: about the company or the team, the job's tasks, benefits, pay, the hiring process or how to apply." },
} as const;
const lines = (text: string) =>
  text
    .split("\n")
    .map((line) => citationText(line))
    .filter(Boolean);

function customEntries(sections: readonly CustomSection[], countsAs: CustomSection["countsAs"]) {
  return sections
    .filter((section) => section.countsAs === countsAs)
    .map((section) => ({
      section: section.title,
      items: section.items
        .filter((item) => item.title.trim() !== "" || item.details.trim() !== "")
        .map((item) =>
          section.format === "ENTRIES"
            ? { title: item.title, subtitle: item.subtitle, dates: formatDateRange(item), details: lines(item.details) }
            : citationText(item.title),
        ),
    }))
    .filter((section) => section.items.length > 0);
}

const yearsOf = (months: number) => Math.round((months / 12) * 10) / 10;

/**
 * What a scoring model reads, grouped by the factor that reads it (M4). Items
 * kept off resumes are in it too: hiding is about a resume's length, not
 * what's true. Never the name, contact details, references or links.
 */
export function scoringState(posting: ScoringPosting, { data: profile, levels, workplace }: ScoringProfile, today = new Date()) {
  const skillNames = new Map(profile.skills.map((skill) => [skill.id, skill.name]));
  const skillsOf = (ids: readonly string[]) => ids.flatMap((id) => skillNames.get(id) ?? []);
  const role = (entry: ProfileData["experience"][number]) => ({
    role: entry.role,
    company: entry.company,
    ...(entry.descriptor.trim() ? { about: entry.descriptor.trim() } : {}),
    location: entry.location,
    dates: formatDateRange(entry),
    bullets: lines(entry.bullets),
    skillsUsed: skillsOf(entry.skillIds),
  });
  const paid = paidRoles(profile.experience);
  const facts = factTexts(profile.facts);
  const { basics } = profile;
  return {
    posting: { title: posting.title, company: posting.company, place: posting.place, remote: posting.remote, salary: posting.salary, text: posting.description.trim() },
    candidate: {
      headline: basics.headline,
      summary: basics.summary,
      skills: profile.skills.map((skill) => skill.name),
      languages: profile.languages.map((language) => `${language.name}: ${languageLevelLabel(language.level)}`),
      ...(facts.length > 0 ? { factsAboutMe: facts } : {}),
      workExperience: {
        roles: paid.map(role),
        ...(customEntries(profile.customSections, "WORK_EXPERIENCE").length > 0 ? { otherWork: customEntries(profile.customSections, "WORK_EXPERIENCE") } : {}),
      },
      extraActivities: {
        projects: profile.projects.map((entry) => ({ name: entry.name, dates: formatDateRange(entry), bullets: lines(entry.bullets), skillsUsed: skillsOf(entry.skillIds) })),
        volunteering: profile.experience.filter((entry) => entry.volunteering).map(role),
        certifications: profile.certifications
          .filter((entry) => entry.name.trim() !== "")
          .map((entry) => ({
            name: entry.name,
            issuer: entry.issuer,
            obtained: formatMonthYear(entry.year, entry.month),
            ...(entry.expiryYear === null ? {} : { validUntil: formatMonthYear(entry.expiryYear, entry.expiryMonth) }),
          })),
        publications: profile.publications.filter((entry) => entry.citation.trim() !== "").map((entry) => citationText(entry.citation)),
        otherActivities: customEntries(profile.customSections, "EXTRA_ACTIVITIES"),
      },
      education: {
        degrees: profile.education.map((entry) => ({ degree: entry.degree, school: entry.school, dates: formatDateRange(entry), notes: entry.notes })),
        ...(customEntries(profile.customSections, "EDUCATION").length > 0 ? { otherEducation: customEntries(profile.customSections, "EDUCATION") } : {}),
      },
      ...seniorityAndLocation({ data: profile, levels, workplace }, today),
    },
  };
}

/** The levels a profile is for and where it wants to work, as the scorer reads them. */
function seniorityAndLocation({ data: profile, levels, workplace }: ScoringProfile, today = new Date()) {
  const { basics } = profile;
  return {
    seniority: {
      levels: levelRangeLabel(levels),
      // Models add up date ranges badly (#279): counted here, overlapping roles once.
      yearsOfPaidWork: yearsOf(experienceMonths(profile, today)),
      roles: paidRoles(profile.experience).map((entry) => ({ role: entry.role, dates: formatDateRange(entry) })),
    },
    location: {
      livesIn: [basics.city, basics.country].filter(Boolean).join(", "),
      waysOfWorking: workplace.modes.map((mode) => WORK_MODES.find((option) => option.value === mode)?.label ?? mode),
      ...(workplace.modes.some((mode) => mode !== "REMOTE")
        ? { onSiteOrHybrid: { withinKmOfHome: workplace.radiusKm, otherPlaces: workplace.otherPlaces } }
        : {}),
      ...(workplace.modes.includes("REMOTE")
        ? {
            remoteForEmployersIn:
              workplace.remoteOpenTo === "countries"
                ? workplace.remoteCountries.map((code) => code.toUpperCase())
                : (REMOTE_OPEN_TO.find((option) => option.value === workplace.remoteOpenTo)?.label ?? workplace.remoteOpenTo),
          }
        : {}),
      willingToMove: workplace.relocate ? (workplace.relocatePlaces.length > 0 ? workplace.relocatePlaces : true) : false,
    },
  };
}

/** What the nearest level says. */
const levelSays = (value: number, levels: readonly Level[]) => levels[Math.round(value * (levels.length - 1))].says;

/** A level answer with the model's reason, or the level's own words when it gave none. */
export function levelAnswer(value: number, levels: readonly Level[], reason?: string | null): LevelAnswer {
  const clamped = Math.min(1, Math.max(0, Number.isFinite(value) ? value : 0));
  return { value: clamped, reason: reason?.trim() || levelSays(clamped, levels) };
}
