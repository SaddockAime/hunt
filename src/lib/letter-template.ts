// hunt: a cover letter without AI. The user's own template (Settings, saved
// from New application's "Without AI"), or this default, with its blanks
// filled in from the profile and the job: {company}, {role}, {name},
// {summary} and {skills}. A blank with nothing to fill it is left out, and so
// is a paragraph that's left with nothing in it.

import { plainText, skillSpellings } from "@/lib/scoring/basic";
import { stylePack } from "@/lib/writing/packs";

export const LETTER_BLANKS = ["company", "role", "name", "summary", "skills"] as const;
export type LetterBlank = (typeof LETTER_BLANKS)[number];

// hunt: plain and direct, without the stock opening a reader skips.
export const DEFAULT_LETTER_TEMPLATE = `I'm applying for the {role} role at {company}.

{summary}

My main skills are {skills}. My CV, attached, shows where I've used them.

I'd be glad to talk about the role whenever it suits you. Thank you for reading.`;

/** hunt: the default in French, written as a French letter goes, not translated. */
const FRENCH_LETTER_TEMPLATE = `Je vous adresse ma candidature au poste de {role} chez {company}.

{summary}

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
  /** hunt: the posting, so {skills} names the ones it asks for first. */
  posting?: string;
};

/** Words that start a sentence a letter can take as it is. */
const SENTENCE_STARTS = new Set(
  (
    "i i'm i've i'd my me as with over having since after for in at currently today the this that our we here throughout during previously " +
    "most recently when while from working building leading helping a an one two three four five " +
    // What someone did, as a resume says it: "Built …", "Lead …".
    "build built lead led run ran make made grow grew write wrote drive drove win won teach taught bring brought set oversee oversaw " +
    "begin began take took design develop manage create deliver help work own ship launch love enjoy bring thrive specialise specialize"
  ).split(" "),
);
/** Words ending in -ed that describe a person ("Experienced engineer"), not what they did ("Built …"). */
const ED_ADJECTIVES = new Set("experienced skilled dedicated motivated accomplished seasoned talented driven certified qualified self-motivated results-driven detail-oriented".split(" "));

/**
 * One sentence of a resume summary in the first person, as a letter says it
 * (hunt): "Software Engineer with …" → "I am a software engineer with …",
 * "4+ years of …" → "I have 4+ years of …". Anything else stays as written.
 */
function firstPerson(sentence: string): string {
  const text = sentence.trim();
  const first = text.split(/\s+/)[0] ?? "";
  const word = first.toLowerCase().replace(/[^a-z'-]/g, "");
  if (/^\d/.test(first) && /^\S+\s+(?:years?|yrs)\b/i.test(text)) return `I have ${text}`;
  if (!word) return text;
  if (SENTENCE_STARTS.has(word) || /ing$/.test(word) || (/ed$/.test(word) && !ED_ADJECTIVES.has(word))) return text;
  if (!/^\p{Lu}\p{Ll}/u.test(first)) return text;
  // The job title in lower case ("Software Engineer" → "software engineer"), up to four words; not what follows, nor acronyms.
  const title = /^(?:\p{Lu}\p{Ll}+(?:-\p{L}+)?\s+){0,3}\p{Lu}\p{Ll}+(?:-\p{L}+)?(?=[\s,(]|$)/u.exec(text)?.[0] ?? first;
  const lowered = `${title.toLowerCase()}${text.slice(title.length)}`;
  return `I am ${/^[aeiou]/i.test(word) ? "an" : "a"} ${lowered}`;
}

/** A resume summary as the letter's paragraph: each sentence in the first person, ending with a full stop. */
export function summaryForLetter(summary: string): string {
  const text = summary.replace(/\s+/g, " ").trim();
  if (!text) return "";
  const sentences = text.split(/(?<=[.!?])\s+(?=[\p{Lu}\d])/u).map(firstPerson);
  const joined = sentences.join(" ");
  return /[.!?]$/.test(joined) ? joined : `${joined}.`;
}

/** The skills, those the posting names first (in the profile's order within each), when there's a posting. */
export function skillsForPosting(skills: readonly string[], posting = ""): string[] {
  const text = ` ${plainText(posting)} ${plainText(posting).replace(/\//g, " ")} `;
  if (!text.trim()) return [...skills];
  const named = (skill: string) => skillSpellings(skill).some((spelling) => text.includes(` ${spelling} `));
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
