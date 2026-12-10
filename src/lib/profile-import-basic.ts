import { LanguageLevel } from "@/generated/prisma/enums";
import { countryCodeFor, countryName } from "@/lib/job-search/countries";

import type { ImportedProfile } from "./profile-import";

// hunt (#25): a resume read into a profile without AI. Rules, not a model:
// contact details by their shape (an email, a phone number, a LinkedIn
// link), then the resume's sections by their headings (Experience,
// Education, Skills…), each entry by its dates. It reads the usual
// one-column resume well and a designed one less so; the preview shows
// everything before anything goes into the profile, so the user checks it
// there, as with the AI's reading. Pure, for the tests and the server.

/** Kept with the reading, like an AI prompt's version. */
export const BASIC_IMPORT_VERSION = "hunt-basic-import@1";

type Section = "summary" | "experience" | "volunteering" | "education" | "skills" | "projects" | "certifications" | "languages" | "references" | "publications" | "other";

/** Headings, lower case and without punctuation, to the section they start. */
const HEADINGS: readonly [RegExp, Section][] = [
  [/^(?:professional )?(?:summary|profile|about(?: me)?|objective|career objective|personal statement|overview)$/, "summary"],
  [/^(?:(?:professional|work|relevant|employment|career) )?(?:experience|history|employment)(?: history)?$|^work$|^employment$/, "experience"],
  [/^volunteer(?:ing)?(?: experience| work)?$|^community(?: service| involvement)?$/, "volunteering"],
  [/^(?:education|academic background|academics|qualifications|education and training)$/, "education"],
  [/^(?:(?:technical|core|key|professional) )?(?:skills|competencies|expertise)(?: and tools)?$|^technolog(?:y|ies)(?: stack)?$|^tech stack$|^tools(?: and technologies)?$/, "skills"],
  [/^(?:(?:personal|selected|key|side) )?projects$/, "projects"],
  [/^(?:certifications?|certificates?|licen[cs]es?(?: and certifications?)?|certifications? and (?:awards|training)|courses|training)$/, "certifications"],
  [/^languages?(?: spoken)?$/, "languages"],
  [/^references?$/, "references"],
  [/^publications?$/, "publications"],
  [/^(?:awards|honou?rs|achievements|interests|hobbies|activities|leadership)$/, "other"],
];

const MONTHS: Record<string, number> = {
  jan: 1, january: 1, feb: 2, february: 2, mar: 3, march: 3, apr: 4, april: 4, may: 5, jun: 6, june: 6, jul: 7, july: 7, aug: 8, august: 8,
  sep: 9, sept: 9, september: 9, oct: 10, october: 10, nov: 11, november: 11, dec: 12, december: 12,
};
const MONTH = "(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\\.?";
/** "Sept 2025", "09/2025", "2025-09", "2025". */
const POINT = `(?:${MONTH}\\s+\\d{4}|\\d{1,2}[/.]\\d{4}|\\d{4}[-/]\\d{1,2}|\\d{4})`;
const NOW = "(?:present|current(?:ly)?|now|today|ongoing|date)";
const RANGE = new RegExp(`(${POINT})\\s*(?:[-–—]+|to|until)\\s*(${POINT}|${NOW})`, "i");
const SINGLE = new RegExp(`\\b(${POINT})\\b`, "i");

const BULLET = /^\s*(?:[-*•·▪◦●‣–—✓✔→]|\d{1,2}[.)])\s+/u;
const EMAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/;
const PHONE = /(?:\+\d{1,3}[\s.-]?)?(?:\(\d{1,4}\)[\s.-]?)?\d[\d\s.-]{6,}\d/;
const URL = /(?:https?:\/\/)?(?:www\.)?[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,}(?:\/[^\s,;|)]*)?/i;
const LINKEDIN = /(?:https?:\/\/)?(?:[a-z]{2,3}\.)?linkedin\.com\/in\/[^\s,;|)]+|\blinkedin(?:\.com)?\s*[/:]\s*(?:in\/)?([\w-]+)/i;
const DEGREE = /\b(?:b\.?\s?sc|bsc|b\.?\s?a|ba|b\.?\s?eng|beng|b\.?\s?tech|btech|m\.?\s?sc|msc|m\.?\s?a|mba|m\.?\s?eng|meng|phd|ph\.d|bachelor\w*|master\w*|doctor\w*|diploma|degree|associate|certificate|a[- ]levels?|advanced level|o[- ]levels?|high school|secondary|licence|licenciatura|hons?|honours)\b/i;
/** Between a role and its company, or a name and its issuer. */
const SEPARATOR = /\s+(?:at|@|[-–—|•·])\s+|\s*[|•·]\s*|,\s+/;

type Span = { startYear: number | null; startMonth: number | null; endYear: number | null; endMonth: number | null; current: boolean };
const NO_SPAN: Span = { startYear: null, startMonth: null, endYear: null, endMonth: null, current: false };

/** A point in time: its year, and its month when it says one. */
function point(text: string): { year: number; month: number | null } | null {
  const value = text.trim().toLowerCase().replace(/\.$/, "");
  let match = /^([a-z]+)\.?\s+(\d{4})$/.exec(value);
  if (match && MONTHS[match[1]]) return { year: Number(match[2]), month: MONTHS[match[1]] };
  match = /^(\d{1,2})[/.](\d{4})$/.exec(value);
  if (match) return { year: Number(match[2]), month: Number(match[1]) >= 1 && Number(match[1]) <= 12 ? Number(match[1]) : null };
  match = /^(\d{4})[-/](\d{1,2})$/.exec(value);
  if (match) return { year: Number(match[1]), month: Number(match[2]) >= 1 && Number(match[2]) <= 12 ? Number(match[2]) : null };
  match = /^(\d{4})$/.exec(value);
  if (match) return { year: Number(match[1]), month: null };
  return null;
}

/** The dates a line gives, and the line without them; null when it gives none. */
function spanIn(line: string): { span: Span; rest: string } | null {
  const range = RANGE.exec(line);
  if (range) {
    const start = point(range[1]);
    const current = new RegExp(`^${NOW}$`, "i").test(range[2].trim());
    const end = current ? null : point(range[2]);
    return {
      span: { startYear: start?.year ?? null, startMonth: start?.month ?? null, endYear: end?.year ?? null, endMonth: end?.month ?? null, current },
      rest: tidy(line.replace(range[0], " ")),
    };
  }
  const single = SINGLE.exec(line);
  const at = single ? point(single[1]) : null;
  if (single && at && at.year >= 1950 && at.year <= 2100) {
    return { span: { ...NO_SPAN, endYear: at.year, endMonth: at.month }, rest: tidy(line.replace(single[0], " ")) };
  }
  return null;
}

/** A line without stray separators, brackets left empty or doubled spaces. */
const tidy = (text: string) =>
  text
    .replace(/\(\s*\)|\[\s*\]/g, " ")
    .replace(/\s+/g, " ")
    .replace(/^[\s,;|•·:–—-]+|[\s,;|•·:–—-]+$/g, "")
    .trim();

/** The section a line heads, or null when it isn't a heading. */
function headingOf(line: string): Section | null {
  const text = line
    .replace(/^#+\s*/, "")
    .replace(/[*_:]+/g, "")
    .replace(/&/g, "and")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
  if (!text || text.length > 40) return null;
  for (const [pattern, section] of HEADINGS) if (pattern.test(text)) return section;
  return null;
}

/** A place: "Kigali, Rwanda" as its city and country, when the country is one. */
function placeOf(text: string): { city: string; country: string } | null {
  const parts = text.split(/\s*,\s*/).map((part) => part.trim()).filter(Boolean);
  if (parts.length === 0 || parts.length > 3) return null;
  const code = countryCodeFor(parts.at(-1)!);
  if (!code || /\d|@/.test(text)) return null;
  return { city: parts.length > 1 ? parts[0] : "", country: countryName(code) };
}

/** Lines grouped into entries: each starts at a line with dates, or a line that isn't a bullet after bullets. */
function entries(lines: readonly string[]): string[][] {
  const groups: string[][] = [];
  let current: string[] = [];
  let sawBullet = false;
  let sawDates = false;
  for (const line of lines) {
    const bullet = BULLET.test(line);
    const dated = !bullet && spanIn(line) !== null;
    // A new entry: a heading line after the last one's bullets, or a second set of dates.
    if (current.length > 0 && !bullet && (sawBullet || (dated && sawDates))) {
      groups.push(current);
      current = [];
      sawBullet = false;
      sawDates = false;
    }
    current.push(line);
    if (bullet) sawBullet = true;
    if (dated) sawDates = true;
  }
  if (current.length > 0) groups.push(current);
  return groups;
}

/** An entry's head (its first lines, dates taken out) and its bullets. */
function entryParts(group: readonly string[]): { head: string[]; bullets: string[]; span: Span; location: string } {
  let span = NO_SPAN;
  let location = "";
  const head: string[] = [];
  const bullets: string[] = [];
  for (const line of group) {
    if (BULLET.test(line)) {
      bullets.push(line.replace(BULLET, "").trim());
      continue;
    }
    // Once the bullets start, lines without one continue them.
    if (bullets.length > 0) {
      bullets[bullets.length - 1] += ` ${line.trim()}`;
      continue;
    }
    const dated = span === NO_SPAN ? spanIn(line) : null;
    let rest = dated ? dated.rest : line.trim();
    if (dated) span = dated.span;
    // A place on the line ("Kigali, Rwanda", "Remote"), at its end.
    const where = /(?:^|[|,–—-]\s*)((?:remote|hybrid|on[- ]site)|[\p{L} .'-]+,\s*[\p{L} .'-]+)$/iu.exec(rest);
    if (where && !location && (/^(?:remote|hybrid|on[- ]site)$/i.test(where[1].trim()) || placeOf(where[1]))) {
      location = where[1].trim();
      rest = tidy(rest.slice(0, where.index));
    }
    if (rest) head.push(rest);
  }
  return { head, bullets, span, location };
}

/** "Role — Company" or "Role at Company" in two; one line or two lines alike. */
function twoParts(head: readonly string[]): [string, string] {
  if (head.length >= 2) return [head[0], head.slice(1).join(", ")];
  const [line = ""] = head;
  const parts = line.split(SEPARATOR).map(tidy).filter(Boolean);
  if (parts.length >= 2) return [parts[0], parts.slice(1).join(", ")];
  return [line, ""];
}

/** Every item of a list section: "Languages: TypeScript, Go" and "- React" alike. */
function listItems(lines: readonly string[]): string[] {
  const items: string[] = [];
  for (const raw of lines) {
    const line = raw.replace(BULLET, "").replace(/^[^:]{1,40}:\s*/, "");
    for (const item of line.split(/\s*[,;|•·]\s*|\s{3,}/)) {
      const name = tidy(item.replace(/\.$/, ""));
      if (name && name.length <= 40 && !items.some((known) => known.toLowerCase() === name.toLowerCase())) items.push(name);
    }
  }
  return items;
}

const LEVELS: readonly [RegExp, LanguageLevel][] = [
  [/\b(?:native|mother tongue|first language)\b/i, LanguageLevel.NATIVE],
  [/\bc2\b|\b(?:bilingual|full professional|mastery)\b/i, LanguageLevel.C2],
  [/\bc1\b|\b(?:fluent|advanced|proficient)\b/i, LanguageLevel.C1],
  [/\bb2\b|\b(?:upper[- ]intermediate|professional working)\b/i, LanguageLevel.B2],
  [/\bb1\b|\b(?:intermediate|conversational|working)\b/i, LanguageLevel.B1],
  [/\ba2\b|\b(?:elementary|basic|limited)\b/i, LanguageLevel.A2],
  [/\ba1\b|\b(?:beginner)\b/i, LanguageLevel.A1],
];

function languagesOf(lines: readonly string[]): ImportedProfile["languages"] {
  const found: ImportedProfile["languages"] = [];
  for (const raw of lines) {
    for (const item of raw.replace(BULLET, "").split(/\s*[,;|•·]\s*(?=[\p{Lu}])/u)) {
      const match = /^([\p{L} ]+?)\s*(?:[:(–—-]\s*(.+?)\)?)?$/u.exec(item.trim());
      if (!match) continue;
      const name = match[1].trim();
      const said = match[2] ?? "";
      const level = LEVELS.find(([pattern]) => pattern.test(said));
      if (name && name.length <= 30) found.push({ name, level: level?.[1] ?? LanguageLevel.B2, levelGiven: Boolean(level) });
    }
  }
  return found;
}

/** The first link in a text, with https:// when it has none. */
function linkIn(text: string): string {
  const match = URL.exec(text);
  if (!match || EMAIL.test(match[0])) return "";
  return /^https?:\/\//i.test(match[0]) ? match[0] : `https://${match[0]}`;
}

/** A resume's text as a profile, for the import's preview. */
export function readResumeWithoutAi(text: string): ImportedProfile {
  const lines = text
    .replace(/\r\n?/g, "\n")
    .split("\n")
    // Markdown's marks off: "### Data Analyst" and "**Skills**" read as their words.
    .map((line) => line.replace(/^\s*#{1,6}\s+/, "").replace(/\*\*|__/g, "").replace(/\s+$/, ""))
    .filter((line) => line.trim() && !/^[-=_*]{3,}$/.test(line.trim()));

  // The sections, in order; what comes before the first heading is the top: name and contact details.
  const top: string[] = [];
  const sections: { section: Section; lines: string[] }[] = [];
  for (const line of lines) {
    const heading = headingOf(line);
    if (heading) sections.push({ section: heading, lines: [] });
    else if (sections.length === 0) top.push(line.trim());
    else sections.at(-1)!.lines.push(line);
  }
  const of = (section: Section) => sections.filter((entry) => entry.section === section).flatMap((entry) => entry.lines);

  // Basics: the top lines, by their shape.
  const basics: ImportedProfile["basics"] = {};
  const all = top.join("\n");
  const email = EMAIL.exec(all)?.[0];
  if (email) basics.email = email;
  const linkedin = LINKEDIN.exec(all);
  if (linkedin) basics.linkedin = linkedin[1] ? `linkedin.com/in/${linkedin[1]}` : linkedin[0].replace(/^https?:\/\/(?:www\.)?/i, "");
  const phone = PHONE.exec(all.replace(EMAIL, " ").replace(LINKEDIN, " "))?.[0];
  if (phone && phone.replace(/\D/g, "").length >= 8) basics.phone = phone.trim();
  for (const line of top) {
    for (const part of line.split(/\s*[|•·]\s*|\s{2,}/)) {
      const piece = part.replace(/^(?:email|e-mail|phone|tel|mobile|address|location|web(?:site)?|portfolio|github|linkedin)(?:\s*:\s*|\s+)/i, "").trim();
      if (!piece || EMAIL.test(piece) || LINKEDIN.test(part) || (basics.phone && piece.includes(basics.phone))) continue;
      const place = placeOf(piece);
      if (place && !basics.country) {
        if (place.city) basics.city = place.city;
        basics.country = place.country;
        continue;
      }
      const link = /\.[a-z]{2,}(?:\/|$)/i.test(piece) ? linkIn(piece) : /^github\b/i.test(part) ? `https://github.com/${piece.replace(/^\/+/, "")}` : "";
      if (link && !basics.website) basics.website = link;
    }
  }
  // The name: the first top line that's two to five words with no digits or links.
  const nameLine = top.find((line) => /^[\p{L}][\p{L}' .-]+$/u.test(line.replace(/^#+\s*/, "")) && line.trim().split(/\s+/).length >= 2 && line.trim().split(/\s+/).length <= 5);
  if (nameLine) basics.name = nameLine.replace(/^#+\s*/, "").trim();
  // The headline: the next short line that isn't contact details.
  const after = nameLine ? top.slice(top.indexOf(nameLine) + 1) : top;
  const headline = after.find((line) => line.length <= 80 && !EMAIL.test(line) && !LINKEDIN.test(line) && !/\d{3}/.test(line) && !placeOf(line) && !URL.test(line));
  if (headline) basics.headline = headline.replace(/^#+\s*/, "").trim();
  const summary = of("summary")
    .map((line) => line.replace(BULLET, "").trim())
    .join(" ")
    .trim();
  if (summary) basics.summary = summary;

  const work = (section: Section, volunteering: boolean): ImportedProfile["experience"] =>
    entries(of(section)).map((group) => {
      const { head, bullets, span, location } = entryParts(group);
      const [role, company] = twoParts(head);
      return { role, company, location, descriptor: "", volunteering, bullets: bullets.join("\n"), skills: [], ...span, unverified: [] };
    });

  const education: ImportedProfile["education"] = entries(of("education")).map((group) => {
    const { head, bullets, span } = entryParts(group);
    const [first, second] = twoParts(head);
    // The part naming a degree is the degree; the other, the school.
    const [degree, school] = !DEGREE.test(first) && DEGREE.test(second) ? [second, first] : [first, second];
    return { degree, school, notes: bullets.join("\n"), ...span, unverified: [] };
  });

  const projects: ImportedProfile["projects"] = entries(of("projects")).map((group) => {
    const { head, bullets, span } = entryParts(group);
    const link = linkIn(group.join(" "));
    const name = tidy((head[0] ?? "").replace(URL, " ")) || head[0] || "";
    return { name, link, bullets: bullets.join("\n"), skills: [], ...span, unverified: [] };
  });

  const certifications: ImportedProfile["certifications"] = of("certifications").map((raw) => {
    const line = raw.replace(BULLET, "").trim();
    const dated = spanIn(line);
    const rest = dated ? dated.rest : line;
    const parts = rest.split(/\s+(?:by|from|[-–—|])\s+|\s*,\s*|\s*\(\s*|\)\s*/).map(tidy).filter(Boolean);
    return {
      name: parts[0] ?? rest,
      issuer: parts[1] ?? "",
      year: dated?.span.endYear ?? dated?.span.startYear ?? null,
      month: dated?.span.endMonth ?? dated?.span.startMonth ?? null,
      expiryYear: null,
      expiryMonth: null,
      credentialId: "",
      link: linkIn(line),
      unverified: [],
    };
  });

  return {
    basics,
    skills: listItems(of("skills")).map((name) => ({ name, found: true })),
    languages: languagesOf(of("languages")),
    experience: [...work("experience", false), ...work("volunteering", true)],
    projects,
    education,
    certifications,
    publications: of("publications").map((line) => ({ citation: line.replace(BULLET, "").trim(), link: linkIn(line), unverified: [] })),
    references: [],
    leftOut: [],
    levels: null,
  };
}
