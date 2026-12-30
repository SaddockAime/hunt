// hunt: a cover letter without AI. The user's own template (Settings, saved
// from New application's "Without AI"), or this default, with its blanks
// filled in from the profile and the job: {company}, {role}, {name},
// {summary}, {experience} (the latest job and what was done in it) and
// {skills}. A blank with nothing to fill it is left out, and so
// is a paragraph that's left with nothing in it.

import { paidRoles, type ProfileData } from "@/lib/profile";
import { ROLE_WORD } from "@/lib/role-words";
import { skillMatcher } from "@/lib/scoring/basic";
import { stylePack } from "@/lib/writing/packs";

export const LETTER_BLANKS = ["company", "role", "name", "summary", "experience", "skills"] as const;
type LetterBlank = (typeof LETTER_BLANKS)[number];

// hunt: plain and direct, without the stock opening a reader skips.
export const DEFAULT_LETTER_TEMPLATE = `I'm applying for the {role} role at {company}.

{summary}

{experience}

My main skills are {skills}. My CV, attached, shows where I've used them.

I'd be glad to talk about the role whenever it suits you. Thank you for reading.`;

/** hunt: the default in French, written as a French letter goes, not translated. */
const FRENCH_LETTER_TEMPLATE = `Je vous adresse ma candidature au poste de {role} chez {company}.

{summary}

{experience}

Mes principales compétences sont {skills}. Mon CV, ci-joint, montre où je les ai mises en pratique.

Je me tiens à votre disposition pour un entretien.`;

const LETTER_TEMPLATES: Record<string, string> = { en: DEFAULT_LETTER_TEMPLATE, fr: FRENCH_LETTER_TEMPLATE };

/** hunt: the default template in the documents' language, English for one without its own. */
export function defaultLetterTemplate(language: string | null | undefined): string {
  return LETTER_TEMPLATES[stylePack(language).tag] ?? DEFAULT_LETTER_TEMPLATE;
}

/** Whether a template is one of hunt's defaults, which isn't saved as the user's own. */
export function isDefaultLetterTemplate(template: string): boolean {
  return Object.values(LETTER_TEMPLATES).some((entry) => entry.trim() === template.trim());
}

/** How many skills {skills} names: those the posting asks for first, then in the profile's order. */
const SKILLS_IN_LETTER = 5;

/** "A, B and C", with the language's "and". */
function listed(items: readonly string[], and = "and"): string {
  if (items.length <= 1) return items.join("");
  return `${items.slice(0, -1).join(", ")} ${and} ${items.at(-1)}`;
}

export type LetterValues = {
  company: string;
  role: string;
  name: string;
  summary: string;
  skills: readonly string[];
  experience?: readonly Role[];
  /** hunt: the posting, so {skills} names the ones it asks for first. */
  posting?: string;
};

/** "a" or "an" before a job title ("an Analyst", "an HR Officer", "a UX Designer"). */
const article = (title: string) => (!/^U[A-Z]|^Uni/.test(title) && /^(?:[AEIOUaeiou]|[FHLMNRSX][A-Z]\b)/.test(title) ? "an" : "a");

/** How a line starts when it says what was done ("Built …") or what's done ("Build …"); words that describe a person don't ("Experienced …"). */
const DID = /^(?!(?:Experienced|Skilled|Dedicated|Motivated|Accomplished|Seasoned|Talented|Certified|Qualified)$)(?:\p{Lu}\p{Ll}+ed|Built|Led|Ran|Made|Wrote|Drove|Won|Taught|Brought|Set|Oversaw|Began|Took|Grew)$/u;
const DOES = /^(?:Build|Develop|Design|Lead|Manage|Maintain|Create|Deliver|Run|Write|Support|Teach|Coordinate|Analy[sz]e|Prepare|Implement|Train|Oversee|Handle|Help|Work)$/;

/** Words that can't stand before a job title, so what follows them isn't the sentence's subject ("Passionate about developer tools"). */
const NOT_BEFORE_TITLE = new Set("i my we our you your the a an this that about as at by for from in of on to with when while after before since over".split(" "));

/**
 * Whether a sentence opens by naming what the person is: a job title among its
 * first words, with nothing but describing words before it.
 */
function opensWithTitle(text: string): boolean {
  const words = text.split(/\s+/).slice(0, 4);
  const at = words.findIndex((word) => ROLE_WORD.test(word));
  return at >= 0 && !words.slice(0, at).some((word) => NOT_BEFORE_TITLE.has(word.toLowerCase()));
}

/**
 * One sentence of a resume summary in the first person, as a letter says it
 * (hunt): "Software Engineer with …" → "I am a software engineer with …",
 * "4+ years of …" → "I have 4+ years of …". Anything else stays as written.
 */
function firstPerson(sentence: string): string {
  const text = sentence.trim();
  if (/^\d+\+?\s+(?:years?|yrs)\b/i.test(text)) return `I have ${text}`;
  // Already about "I", or opening with what was done ("Trained ten agents") or something else than a title.
  const first = text.split(/\s+/)[0]!;
  if (/\bI\b/.test(text) || DID.test(first) || DOES.test(first) || /ing$/.test(first) || !/^\p{Lu}\p{Ll}/u.test(first) || !opensWithTitle(text)) return text;
  // The job title in lower case ("Software Engineer" → "software engineer"), up to four words; not what follows, nor acronyms.
  const title = /^(?:\p{Lu}\p{Ll}+(?:-\p{L}+)?\s+){0,3}\p{Lu}\p{Ll}+(?:-\p{L}+)?(?=[\s,(]|$)/u.exec(text)?.[0] ?? first;
  return `I am ${article(text)} ${title.toLowerCase()}${text.slice(title.length)}`;
}

/** A resume summary as the letter's paragraph: each sentence in the first person, ending with a full stop. */
export function summaryForLetter(summary: string): string {
  const text = summary.replace(/\s+/g, " ").trim();
  if (!text) return "";
  const sentences = text.split(/(?<=[.!?])\s+(?=[\p{Lu}\d])/u).map(firstPerson);
  const joined = sentences.join(" ");
  return /[.!?]$/.test(joined) ? joined : `${joined}.`;
}

type Role = Pick<ProfileData["experience"][number], "role" | "company" | "bullets" | "current" | "volunteering" | "startYear" | "startMonth" | "endYear" | "endMonth">;

/** How much of the latest job a letter tells: this many of its points, none longer than this. */
const POINTS_IN_LETTER = 2;
const POINT_LENGTH = 250;
/** A point as a sentence about "I", or "" when it isn't written as something done. */
function pointSentence(point: string, current: boolean): string {
  const [first = "", ...rest] = point.split(" ");
  if (!(DID.test(first) || (current && DOES.test(first))) || rest.length === 0) return "";
  return `I ${first.toLowerCase()} ${rest.join(" ").replace(/[.;,]+$/, "")}.`;
}

/**
 * The latest paid job as a letter's paragraph (hunt): where, as what, and up
 * to two of its points, those naming skills the posting asks for first.
 * Points are told in English only: their grammar is.
 */
export function experienceForLetter(experience: readonly Role[], { language = "en", skills = [], posting = "" }: { language?: string; skills?: readonly string[]; posting?: string } = {}): string {
  const month = (year: number | null, value: number | null) => (year === null ? 0 : year * 12 + (value ?? 1));
  const latest = paidRoles(experience)
    .filter((entry) => entry.role.trim())
    .toSorted(
      (a, b) =>
        Number(b.current) - Number(a.current) || month(b.endYear, b.endMonth) - month(a.endYear, a.endMonth) || month(b.startYear, b.startMonth) - month(a.startYear, a.startMonth),
    )[0];
  if (!latest) return "";
  const role = latest.role.trim();
  const company = latest.company.trim().replace(/\.$/, "");
  if (language === "fr") {
    const opening = latest.current ? "Je travaille actuellement comme" : "Dernièrement, j'ai travaillé comme";
    return `${opening} ${role}${company ? ` chez ${company}` : ""}.`;
  }
  const opening = `${latest.current ? "I currently work" : "Most recently, I worked"} as ${article(role)} ${role}${company ? ` at ${company}` : ""}.`;

  // The skills the posting names, so the points that show them come first.
  const lines = posting.split("\n");
  const asked = skills.map(skillMatcher).filter((names) => lines.some(names));
  const shown = (point: string) => asked.filter((names) => names(point)).length;
  const points = latest.bullets
    .split("\n")
    .map((line) => line.replace(/^\s*[-*•]\s*/, "").replace(/\*\*|__/g, "").trim())
    .filter((line) => line && line.length <= POINT_LENGTH)
    .toSorted((a, b) => shown(b) - shown(a))
    .flatMap((line) => pointSentence(line, latest.current) || [])
    .slice(0, POINTS_IN_LETTER)
    .map((sentence, index) => (index === 1 ? sentence.replace(/^I /, "I also ") : sentence));
  return [opening, ...points].join(" ");
}

/** The skills, those the posting names first (in the profile's order within each), when there's a posting. */
export function skillsForPosting(skills: readonly string[], posting = ""): string[] {
  if (!posting.trim()) return [...skills];
  const lines = posting.split("\n");
  const named = (skill: string) => lines.some(skillMatcher(skill));
  return [...skills.filter(named), ...skills.filter((skill) => !named(skill))];
}

/** The template's text with its blanks filled in, with the words of the letter's language (hunt) where something's missing. */
export function fillLetterTemplate(template: string, values: LetterValues, language?: string | null): string {
  const pack = stylePack(language);
  const words = pack.words;
  // The summary in the first person is English grammar; another language's summary goes in as written.
  const summary = pack.tag === "en" ? summaryForLetter(values.summary) : values.summary.replace(/\s+/g, " ").trim().replace(/([^.!?])$/, "$1.");
  const filled: Record<LetterBlank, string> = {
    company: values.company.trim() || words.yourCompany,
    role: values.role.trim() || words.advertised,
    name: values.name.trim(),
    summary,
    experience: experienceForLetter(values.experience ?? [], { language: pack.tag, skills: values.skills, posting: values.posting }),
    skills: listed(skillsForPosting(values.skills.map((skill) => skill.trim()).filter(Boolean), values.posting).slice(0, SKILLS_IN_LETTER), words.and),
  };
  return template
    // French: without a role, "au poste proposé" rather than "au poste de proposé".
    .replace(/au poste de \{role\}/g, values.role.trim() ? "au poste de {role}" : "au poste proposé")
    .replace(/\{(\w+)\}/g, (whole, name: string) => ((LETTER_BLANKS as readonly string[]).includes(name) ? filled[name as LetterBlank] : whole));
}

/** The letter's paragraphs: split at blank lines, each with its lines joined, empty ones left out. */
export function letterParagraphs(text: string): string[] {
  return text
    .replace(/\r\n?/g, "\n")
    .split(/\n\s*\n/)
    .map((paragraph) => paragraph.split("\n").map((line) => line.trim()).filter(Boolean).join(" "))
    .filter((paragraph) => paragraph.replace(/[\s.,;:!?]/g, "") !== "");
}
