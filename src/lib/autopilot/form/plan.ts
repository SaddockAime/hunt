import type { AnswerItem } from "@/lib/answers";
import type { Basics } from "@/lib/profile";

import type { Adapter, FieldKey } from "./adapters";
import type { FormControl, PageSnapshot } from "./snapshot";

// hunt: what autopilot puts in each box of an employer's form, from the profile, the saved answers and
// the PDFs, and what it can't. It's all or nothing: one required box it can't fill with certainty, and
// the form is left to the user. It never ticks an agreement for them, but for the box saying they read
// the employer's privacy notice when they let it; never guesses an answer, and never uses an answer the
// AI drafted.

export type Applicant = {
  basics: Basics;
  /** The employer, as the application names it: a saved answer to "…work for Acme…?" counts for "…work for Zipline…?" too. */
  company: string;
  /** The saved answers for forms (Profile → Answers for forms). */
  answers: readonly AnswerItem[];
  files: { resume: boolean; letter: boolean };
  /** The user lets autopilot tick a required box saying they read the employer's privacy notice. */
  privacy: boolean;
  /** The cover letter's text, for a form that asks for it in a box; "" without one. */
  letterText: string;
};

/** The choice a combo's list must offer, compared as `normalise` compares: whole, or by its start and end. */
export type ComboMatch = { equals: string } | { startsWith: string; endsWith: string };

type FillAction =
  | { kind: "text"; value: string }
  | { kind: "choose"; value: string }
  /** Types `type` into a combo, which may be "", and picks the first choice its list shows that matches. */
  | { kind: "combo"; type: string; match: ComboMatch }
  | { kind: "check" }
  | { kind: "file"; file: "resume" | "letter" };
export type Fill = { ref: string; label: string; action: FillAction };

export type FillPlan = { fills: Fill[]; missing: string[] };

const AUTOCOMPLETE: Readonly<Record<string, FieldKey>> = {
  "given-name": "firstName",
  "family-name": "lastName",
  name: "fullName",
  email: "email",
  tel: "phone",
  "tel-national": "phone",
  organization: "currentCompany",
  "address-level2": "location",
  "country-name": "country",
};

/** What a question's words say it asks, tried in order. */
const LABELS: readonly [RegExp, FieldKey][] = [
  [/\b(first|given) name\b|\bforename\b/, "firstName"],
  [/\b(last|family) name\b|\bsurname\b/, "lastName"],
  [/^(full |your )?name$/, "fullName"],
  [/\be-?mail\b/, "email"],
  [/\b(phone|mobile|telephone)\b/, "phone"],
  [/\blinkedin\b/, "linkedin"],
  [/\bgithub\b/, "github"],
  [/\b(website|portfolio|personal (site|url))\b/, "website"],
  [/\bcover letter\b/, "coverLetterText"],
  [/\b(resume|cv|curriculum vitae)\b/, "resume"],
  [/^(current )?location( city)?$|^(current )?city$|\bwhere (do )?you (live|are based)\b/, "location"],
  [/^country( of residence)?$/, "country"],
  [/\bcurrent (company|employer)\b/, "currentCompany"],
];

/** Voluntary questions about who someone is, which autopilot declines to answer when it may. */
const VOLUNTARY = /\b(gender|sex|race|ethnic|hispanic|latin[oax]|veteran|disabilit|sexual orientation|pronoun|transgender)/;
const DECLINE = /\b(decline|prefer not|(don'?t|do not) (wish|want) to|not to (say|answer|disclose)|rather not)\b/;

/** A box saying the user read the employer's privacy notice, and agreeing to nothing more. */
const PRIVACY = /\bprivacy (policy|notice|statement)\b|\bpersonal data\b|\bdata protection\b/;
const MORE_THAN_PRIVACY =
  /\b(future|other|similar) (jobs?|vacanc\w*|positions?|roles?|opportunit\w*|openings?)\b|\btalent (pool|community|network)\b|\bnewsletters?\b|\bmarketing\b|\bsms\b|\btext messages?\b|\bterms (of (use|service)|and conditions|& conditions)\b/;

/** A question's or choice's words, compared without case, punctuation or the "*" that marks it required. */
const normalise = (text: string) =>
  text
    .replace(/\*\s*required\s*$/i, "")
    .toLowerCase()
    .replace(/[*:?!.,()]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

/** A question as the screens show it: without the "*Required" marks, and a long agreement cut short. */
function shortLabel(label: string): string {
  const words = label
    .replace(/^required\.\s*/i, "")
    .replace(/\*\s*(required)?\s*$/i, "")
    .replace(/\s+/g, " ")
    .trim();
  return words.length > 120 ? `${words.slice(0, 117).trimEnd()}…` : words;
}

/** Whether a combo shows the choice: the desktop app picks by the same rule. */
export function comboMatches(match: ComboMatch, label: string): boolean {
  const words = normalise(label);
  if ("equals" in match) return words === normalise(match.equals);
  return words.startsWith(normalise(match.startsWith)) && words.endsWith(normalise(match.endsWith));
}

/**
 * Whether a combo holds the choice once picked. A list of countries shows "Rwanda +250" and the box
 * then only "+250", so a dialling code alone holds the choice it ends.
 */
export function comboHolds(match: ComboMatch, held: string): boolean {
  if (comboMatches(match, held)) return true;
  return "equals" in match && /^\+\d[\d\s-]*$/.test(held.trim()) && match.equals.trim().endsWith(` ${held.trim()}`);
}

/**
 * Whether a saved answer's question is the form's: the same words, or the same but for where the form
 * names the company, so "…work for Acme in the US?" answers "…work for Zipline in the US?".
 */
function sameQuestion(asked: string, saved: string, company: string): boolean {
  const [form, mine, name] = [normalise(asked), normalise(saved), normalise(company)];
  if (form === mine) return true;
  const at = name ? form.indexOf(name) : -1;
  if (at < 0) return false;
  const [before, after] = [form.slice(0, at), form.slice(at + name.length)];
  if (!/(^|\s)$/.test(before) || !/^(['’]s)?(\s|$)/.test(after)) return false;
  const middle = mine.slice(before.length, mine.length - after.length).trim();
  return mine.length > before.length + after.length && mine.startsWith(before) && mine.endsWith(after) && middle.split(" ").length <= 4;
}

function keyOf(control: FormControl, adapter: Adapter): FieldKey | null {
  for (const [key, names] of Object.entries(adapter.names) as [FieldKey, readonly string[]][]) {
    if (names.includes(control.name) || names.includes(control.id)) return key;
  }
  const token = control.autocomplete.trim().toLowerCase().split(/\s+/).at(-1) ?? "";
  if (AUTOCOMPLETE[token]) return AUTOCOMPLETE[token];
  const label = normalise(control.label);
  // A preferred name or a nickname is the user's to give, not their first name over again.
  if (/\b(preferred|nickname)\b/.test(label)) return null;
  return LABELS.find(([pattern]) => pattern.test(label))?.[1] ?? null;
}

function splitName(name: string): { first: string; last: string } {
  const parts = name.trim().split(/\s+/);
  return parts.length < 2 ? { first: parts[0] ?? "", last: "" } : { first: parts.slice(0, -1).join(" "), last: parts.at(-1)! };
}

/** The user's value for a detail; "" when the profile doesn't have it. */
function valueOf(key: FieldKey, applicant: Applicant): string {
  const { basics } = applicant;
  const name = splitName(basics.name);
  switch (key) {
    case "firstName":
      return name.first;
    case "lastName":
      return name.last;
    case "fullName":
      return basics.name.trim();
    case "email":
      return basics.email.trim();
    case "phone":
      return basics.phone.trim();
    case "location":
      return [basics.city.trim(), basics.country.trim()].filter(Boolean).join(", ");
    case "country":
      return basics.country.trim();
    case "linkedin":
      return basics.linkedin.trim();
    case "website":
      return basics.website.trim();
    case "coverLetterText":
      return applicant.letterText.trim();
    case "github":
    case "currentCompany":
    case "resume":
    case "coverLetterFile":
      return "";
  }
}

/** A choice's words without a country's dialling code, as in "Rwanda +250". */
const withoutCode = (label: string) => label.replace(/\s*\+\d[\d\s-]*$/, "");

/** The option whose words are `wanted`, without case or a dialling code; null when none is. */
const optionNamed = (control: FormControl, wanted: string) =>
  control.options.find((option) => [option.label, withoutCode(option.label)].some((label) => normalise(label) === normalise(wanted))) ?? null;

/** A choice from the options: picked on a select or a radio group, typed into a combo to pick. */
function choose(control: FormControl, label: string, option: { value: string; label: string }): Fill {
  if (control.kind === "combo") return { ref: control.ref, label, action: { kind: "combo", type: "", match: { equals: option.label } } };
  return { ref: control.ref, label, action: { kind: "choose", value: option.value } };
}

/** A place the combo lists only once it's typed: the user's city, in their country. */
function placeFill(control: FormControl, label: string, basics: Basics): Fill | null {
  const [city, country] = [basics.city.trim(), basics.country.trim()];
  return city ? { ref: control.ref, label, action: { kind: "combo", type: city, match: { startsWith: city, endsWith: country } } } : null;
}

function fileFill(control: FormControl, key: FieldKey | null, applicant: Applicant): Fill | null {
  const label = shortLabel(control.label) || "A file";
  if ((key === "resume" || (key === null && /resume|cv/i.test(control.name))) && applicant.files.resume) return { ref: control.ref, label, action: { kind: "file", file: "resume" } };
  if ((key === "coverLetterFile" || key === "coverLetterText") && applicant.files.letter) return { ref: control.ref, label, action: { kind: "file", file: "letter" } };
  return null;
}

/** What to put in one control, or null when autopilot has nothing certain for it. */
function fillFor(control: FormControl, adapter: Adapter, applicant: Applicant): Fill | null {
  const key = keyOf(control, adapter);
  const label = shortLabel(control.label) || control.name;
  if (control.kind === "file") return fileFill(control, key, applicant);
  // An agreement to the employer's terms, or any other box to tick, is the user's to tick; but for the
  // privacy notice's, when they let autopilot tick that one.
  if (control.kind === "checkbox") {
    const words = normalise(control.label);
    return applicant.privacy && control.required && PRIVACY.test(words) && !MORE_THAN_PRIVACY.test(words) ? { ref: control.ref, label, action: { kind: "check" } } : null;
  }
  if (control.kind === "other") return null;

  const question = normalise(control.label);
  const saved = applicant.answers.find((entry) => entry.answer.trim() && sameQuestion(control.label, entry.question, applicant.company));
  const value = key ? valueOf(key, applicant) : (saved?.answer.trim() ?? "");

  if (control.kind === "combo" && control.options.length === 0) {
    if (key === "location") return placeFill(control, label, applicant.basics);
    return value ? { ref: control.ref, label, action: { kind: "combo", type: value, match: { equals: value } } } : null;
  }
  if (control.kind === "select" || control.kind === "radio" || control.kind === "combo") {
    if (value) {
      const option = optionNamed(control, value);
      return option ? choose(control, label, option) : null;
    }
    if (VOLUNTARY.test(question)) {
      const decline = control.options.find((option) => DECLINE.test(normalise(option.label)));
      return decline ? choose(control, label, decline) : null;
    }
    return null;
  }
  return value ? { ref: control.ref, label, action: { kind: "text", value } } : null;
}

/**
 * The plan for a form: what goes where, and the required questions it can't answer. A form with any
 * of those is filled in for the user and never submitted by autopilot.
 */
export function fillPlan(page: PageSnapshot, adapter: Adapter, applicant: Applicant): FillPlan {
  const fills: Fill[] = [];
  const missing: string[] = [];
  for (const control of page.controls) {
    if (!control.visible && control.kind !== "file") continue;
    const fill = fillFor(control, adapter, applicant);
    if (fill) fills.push(fill);
    else if (control.required && !control.value.trim()) missing.push(shortLabel(control.label) || control.name || "A required question");
  }
  return { fills, missing };
}
