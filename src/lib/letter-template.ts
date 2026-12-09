// hunt: a cover letter without AI. The user's own template (Settings, saved
// from New application's "Without AI"), or this default, with its blanks
// filled in from the profile and the job: {company}, {role}, {name},
// {summary} and {skills}. A blank with nothing to fill it is left out, and so
// is a paragraph that's left with nothing in it.

export const LETTER_BLANKS = ["company", "role", "name", "summary", "skills"] as const;
export type LetterBlank = (typeof LETTER_BLANKS)[number];

export const DEFAULT_LETTER_TEMPLATE = `I am writing to apply for the {role} position at {company}.

{summary}

My skills include {skills}. I would welcome the chance to bring them to {company}, and my CV is attached for your consideration.

Thank you for your time. I look forward to hearing from you.`;

/** How many skills {skills} names, in the profile's order. */
const SKILLS_IN_LETTER = 5;

/** "A, B and C". */
function listed(items: readonly string[]): string {
  if (items.length <= 1) return items.join("");
  return `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`;
}

export type LetterValues = { company: string; role: string; name: string; summary: string; skills: readonly string[] };

/** The template's text with its blanks filled in. */
export function fillLetterTemplate(template: string, values: LetterValues): string {
  const filled: Record<LetterBlank, string> = {
    company: values.company.trim() || "your company",
    role: values.role.trim() || "advertised",
    name: values.name.trim(),
    summary: values.summary.trim(),
    skills: listed(values.skills.map((skill) => skill.trim()).filter(Boolean).slice(0, SKILLS_IN_LETTER)),
  };
  return template.replace(/\{(\w+)\}/g, (whole, name: string) => ((LETTER_BLANKS as readonly string[]).includes(name) ? filled[name as LetterBlank] : whole));
}

/** The letter's paragraphs: split at blank lines, each with its lines joined, empty ones left out. */
export function letterParagraphs(text: string): string[] {
  return text
    .replace(/\r\n?/g, "\n")
    .split(/\n\s*\n/)
    .map((paragraph) => paragraph.split("\n").map((line) => line.trim()).filter(Boolean).join(" "))
    .filter((paragraph) => paragraph.replace(/[\s.,;:!?]/g, "") !== "");
}
