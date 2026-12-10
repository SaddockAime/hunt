// hunt: a follow-up without AI. The user's own template (Settings →
// Documents), or this default, with its blanks filled in from the
// application: {company}, {role}, {name} and {date}, the day it was sent.
// The message is only ever drafted: the user reads it, changes it and sends
// it themselves.

export const FOLLOW_UP_BLANKS = ["company", "role", "name", "date"] as const;
type FollowUpBlank = (typeof FOLLOW_UP_BLANKS)[number];

export const DEFAULT_FOLLOW_UP_TEMPLATE = `Dear hiring team,

I applied for the {role} position at {company} on {date} and wanted to follow up. I am still very interested in the role, and I would be glad to send anything else you need.

Thank you for your time and consideration.

Kind regards,
{name}`;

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
export function fillFollowUpTemplate(template: string, values: FollowUpValues): string {
  const date = values.date.trim();
  const filled: Record<FollowUpBlank, string> = {
    company: values.company.trim() || "your organisation",
    role: values.role.trim() || "advertised",
    name: values.name.trim(),
    date: date || "recently",
  };
  return (
    template
      .replace(/\r\n?/g, "\n")
      // Without a day, "on {date}" goes rather than saying "on recently".
      .replace(/[ \t]+on \{date\}/g, date ? " on {date}" : " recently")
      .replace(/\{(\w+)\}/g, (whole, name: string) => ((FOLLOW_UP_BLANKS as readonly string[]).includes(name) ? filled[name as FollowUpBlank] : whole))
      .split("\n")
      .map((line) => line.trimEnd())
      .join("\n")
      .replace(/\n{3,}/g, "\n\n")
      .trim()
  );
}

/** "Following up on my application: Backend Engineer". */
export function followUpSubject(role: string): string {
  return role.trim() ? `Following up on my application: ${role.trim()}` : "Following up on my application";
}
