// hunt: a follow-up without AI. The user's own template (Settings →
// Documents), or this default, with its blanks filled in from the
// application: {company}, {role}, {name} and {date}, the day it was sent.
// The message is only ever drafted: the user reads it, changes it and sends
// it themselves.

import { stylePack } from "@/lib/writing/packs";

export const FOLLOW_UP_BLANKS = ["company", "role", "name", "date"] as const;
type FollowUpBlank = (typeof FOLLOW_UP_BLANKS)[number];

export const DEFAULT_FOLLOW_UP_TEMPLATE = `Dear hiring team,

I applied for the {role} position at {company} on {date} and wanted to follow up. I am still very interested in the role, and I would be glad to send anything else you need.

Thank you for your time and consideration.

Kind regards,
{name}`;

/** hunt: the default in French, as a French follow-up is written. */
const FRENCH_FOLLOW_UP_TEMPLATE = `Madame, Monsieur,

Je vous ai adressé le {date} ma candidature au poste de {role} chez {company}. Ce poste m'intéresse toujours beaucoup, et je peux vous envoyer tout document utile.

Je vous remercie de votre attention et me tiens à votre disposition pour un entretien.

Cordialement,
{name}`;

const FOLLOW_UP_TEMPLATES: Record<string, string> = { en: DEFAULT_FOLLOW_UP_TEMPLATE, fr: FRENCH_FOLLOW_UP_TEMPLATE };

/** The default template in the application's language, English for one without its own. */
export function defaultFollowUpTemplate(language: string | null | undefined): string {
  return FOLLOW_UP_TEMPLATES[stylePack(language).tag] ?? DEFAULT_FOLLOW_UP_TEMPLATE;
}

/** Whether a template is one of hunt's defaults, which isn't kept as the user's own. */
export function isDefaultFollowUpTemplate(template: string): boolean {
  return Object.values(FOLLOW_UP_TEMPLATES).some((entry) => entry.trim() === template.trim());
}

export const MAX_FOLLOW_UP_TEMPLATE = 5_000;

/** What a draft made from the template says it was written with. */
export const FOLLOW_UP_TEMPLATE_VERSION = "hunt-follow-up-template@1";

export type FollowUpValues = {
  company: string;
  role: string;
  name: string;
  /** The day it was sent, as the message says it ("2 November"); "" when that isn't known. */
  date: string;
};

/** The template's text with its blanks filled in; a blank with nothing to fill it reads naturally or drops out. */
export function fillFollowUpTemplate(template: string, values: FollowUpValues, language?: string | null): string {
  const date = values.date.trim();
  const words = stylePack(language).words;
  const filled: Record<FollowUpBlank, string> = {
    // English says "your organisation" here, as it always has.
    company: values.company.trim() || (words.and === "and" ? "your organisation" : words.yourCompany),
    role: values.role.trim() || words.advertised,
    name: values.name.trim(),
    date: date || words.recently,
  };
  return (
    template
      .replace(/\r\n?/g, "\n")
      // French: without a role, "au poste proposé" rather than "au poste de proposé".
      .replace(/au poste de \{role\}/g, values.role.trim() ? "au poste de {role}" : "au poste proposé")
      // Without a day, "on {date}" (French "le {date}") goes rather than saying "on recently".
      .replace(/[ \t]+(on|le) \{date\}/g, (whole, word: string) => (date ? ` ${word} {date}` : ` ${filled.date}`))
      .replace(/\{(\w+)\}/g, (whole, name: string) => ((FOLLOW_UP_BLANKS as readonly string[]).includes(name) ? filled[name as FollowUpBlank] : whole))
      .split("\n")
      .map((line) => line.trimEnd())
      .join("\n")
      .replace(/\n{3,}/g, "\n\n")
      .trim()
  );
}

/** "Following up on my application: Backend Engineer", in French "Suivi de ma candidature : …". */
export function followUpSubject(role: string, language?: string | null): string {
  const french = stylePack(language).tag === "fr";
  const lead = french ? "Suivi de ma candidature" : "Following up on my application";
  return role.trim() ? `${lead}${french ? "\u00a0:" : ":"} ${role.trim()}` : lead;
}
