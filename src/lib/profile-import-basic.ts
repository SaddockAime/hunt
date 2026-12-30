import { LanguageLevel } from "@/generated/prisma/enums";
import { countryCodeFor, countryName } from "@/lib/job-search/countries";
import { experienceMonths, paidRoles } from "@/lib/profile";

import type { ImportedProfile } from "./profile-import";
import type { LevelRange } from "./profile-levels";
import { NO_SPAN, spanIn, tidy, type Span } from "./resume-dates";
import { headingOf, type ResumeSection } from "./resume-headings";
import { ROLE_WORD } from "./role-words";

// hunt (#25): a resume read into a profile without AI. Rules, not a model:
// contact details by their shape (an email, a phone number, a LinkedIn
// link), then the resume's sections by their headings (Experience,
// Education, Skills…), each entry by its dates and its blank lines. The text
// is in reading order already (resume-pdf-text.ts). The preview shows
// everything before anything goes into the profile, so the user checks it
// there, as with the AI's reading. Pure, for the tests and the server.

/** Kept with the reading, like an AI prompt's version. */
export const BASIC_IMPORT_VERSION = "hunt-basic-import@2";

const BULLET = /^\s*(?:[-*•·▪◦●‣–—✓✔→➢❖■◆]|\d{1,2}[.)])\s+/u;
const EMAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/;
const PHONE = /(?:\+\s?\d{1,3}[\s.-]?)?(?:\(\d{1,4}\)[\s.-]?)?\d[\d\s.-]{6,}\d/;
/** A web address: only real domain endings, so "Node.js" and "e.g." aren't one. */
const URL = /(?:https?:\/\/)?(?:www\.)?(?<![\w@.])[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:com|org|net|io|dev|me|rw|co|ug|ke|tz|bi|cd|za|ng|gh|info|app|tech|ai|xyz|site|online|page|design|fr|be|ca|uk|de|nl|us|in)\b(?:\/[^\s,;|)]*)?/i;
const LINKEDIN = /(?:https?:\/\/)?(?:[a-z]{2,3}\.)?linkedin\.com\/in\/([^\s,;|)/]+)|\blinkedin(?:\.com)?\s*[/:]\s*(?:in\/)?([\w-]+)/i;
const GITHUB = /github\.com\/([\w-]+)|\bgithub\s*[/:]\s*@?([\w-]+)/i;
const DEGREE = /\b(?:b\.?\s?sc|bsc|b\.?\s?a|ba|b\.?\s?eng|beng|b\.?\s?tech|btech|bba|llb|m\.?\s?sc|msc|m\.?\s?a|mba|m\.?\s?eng|meng|phd|ph\.d|bachelor\w*|master\w*|doctor\w*|diploma|degree|associate|certificate|a[- ]levels?|a[012]\b|advanced level|o[- ]levels?|ordinary level|high school|secondary|licence|licenciatura|hons?|honours|dipl[oô]me|baccalaur[ée]at)\b/i;
const SCHOOL = /\b(?:university|universit[ée]|college|school|institute|institut|academy|polytechnic|seminary|lyc[ée]e|[ée]cole|iprc|tvet|ulk|unilak|uob|auca|inilak|g\.?s\.)\b/i;
/** Words that make a line's part a job's name, not an employer's. */
const WORK_MODE = /\(?\b(remote|hybrid|on[- ]?site)\b\)?/i;
const KNOWN_LANGUAGES =
  /^(?:kinyarwanda|english|french|fran[çc]ais|anglais|swahili|kiswahili|arabic|german|spanish|portuguese|italian|dutch|russian|chinese|mandarin|japanese|korean|turkish|hindi|urdu|lingala|luganda|kirundi|amharic|somali|hausa|yoruba|igbo|zulu|afrikaans|persian|farsi|polish|swedish|sign language)$/i;
/** A line inside a role that names what it used. */
const TECH_LINE = /^(?:tech(?:nical)? ?(?:skills|stack)|technologies(?: used)?|tools(?: used)?|stack|environment|skills(?: used)?)\s*:\s*/i;
/** A line inside a role that only introduces the list under it. */
const SUBHEADING = /^(?:(?:key )?(?:responsibilities|duties|achievements|accomplishments|tasks|roles?)(?: and (?:responsibilities|duties|achievements))?)\s*:?$/i;

/** Kigali's districts and Rwanda's other towns, which an address often gives without the country. */
const RWANDAN_PLACES = /^(?:kigali(?: city)?|gasabo|kicukiro|nyarugenge|musanze|huye|butare|rubavu|gisenyi|muhanga|rwamagana|nyagatare|rusizi|karongi|gicumbi|bugesera|kamonyi|ruhango|nyanza|gisagara|nyamagabe|nyaruguru|nyamasheke|rutsiro|ngororero|nyabihu|burera|gakenke|rulindo|gatsibo|kayonza|kirehe|ngoma)(?: district)?$/i;

/** A place: "Kigali, Rwanda" or "Rwanda, Kigali" as its city and country, when the country is one, or a Rwandan town. */
function placeOf(text: string): { city: string; country: string } | null {
  const parts = text
    .replace(/\([^)]*\)/g, " ")
    .split(/\s*,\s*|\s+[-–—/]\s+/)
    .map((part) => part.trim())
    .filter(Boolean);
  if (parts.length === 0 || parts.length > 3 || /\d|@/.test(text)) return null;
  const last = countryCodeFor(parts.at(-1)!);
  if (last) return { city: parts.length > 1 ? parts[0] : "", country: countryName(last) };
  const first = parts.length > 1 ? countryCodeFor(parts[0]) : null;
  if (first) return { city: parts.at(-1)!, country: countryName(first) };
  if (!parts.every((part) => RWANDAN_PLACES.test(part))) return null;
  return { city: parts.find((part) => /^kigali/i.test(part)) ? "Kigali" : parts[0], country: countryName("rw") };
}

const placeText = ({ city, country }: { city: string; country: string }) => [titleCase(city), country].filter(Boolean).join(", ");

/** "software engineer" → "Software Engineer"; anything already capitalised stays as written. */
function titleCase(text: string): string {
  if (text !== text.toLowerCase() && text !== text.toUpperCase()) return text;
  return text.toLowerCase().replace(/(^|[\s/(-])(\p{L})/gu, (_, before: string, letter: string) => before + letter.toUpperCase()).replace(/ (And|Of|At|In|For|The|To) /g, (word) => word.toLowerCase());
}

/** Lines in blocks: what blank lines separate. */
function blocks(lines: readonly string[]): string[][] {
  const groups: string[][] = [[]];
  for (const line of lines) {
    if (line) groups.at(-1)!.push(line);
    else if (groups.at(-1)!.length > 0) groups.push([]);
  }
  return groups.filter((group) => group.length > 0);
}

/** A line that says what someone did ("Developed and maintained …"), written without a bullet mark. */
const DID = /^(?:\p{Lu}\p{Ll}+ed|Built|Led|Ran|Made|Wrote|Drove|Taught|Grew|Won|Set|Oversaw|Began|Took)\b(?:\s+\S+){4,}/u;
/** A short line that could name a job, a school or a project, not a sentence about it. */
const couldHead = (line: string) =>
  !BULLET.test(line) && line.length <= 110 && !/^\p{Ll}/u.test(line) && (!/[.!?]$/.test(line) || /\b(?:ltd|inc|co|plc|llc|s\.a|sarl)\.$/i.test(line)) && !TECH_LINE.test(line) && !SUBHEADING.test(line) && !DID.test(line);
/** Whether a part names a job: what's in brackets ("Kivu Labs (Intern)") says less than the words outside. */
const isRole = (part: string) => ROLE_WORD.test(part.replace(/\([^)]*\)/g, " "));

/** "Position: Teller": the labels some resumes put before each part of a job or a degree, in the order they're read. */
const FIELD_LABELS: readonly RegExp[] = [
  /^(?:position(?: held| title)?|post(?: held)?|job title|title|role|designation|poste|fonction|qualification(?: obtained)?|degree|award|dipl[oô]me|certificate obtained)\s*:\s*/i,
  /^(?:employer|company(?: name)?|organi[sz]ation|workplace|place of work|employeur|entreprise|soci[ée]t[ée]|institution|school|university|[ée]cole|[ée]tablissement)\s*:\s*/i,
  /^(?:location|lieu)\s*:\s*/i,
  /^(?:duration|period|dates?|year(?: of (?:completion|graduation))?|p[ée]riode|dur[ée]e|ann[ée]e)\s*:\s*/i,
];
/** Labelled lines that say nothing a resume needs. */
const DROPPED_LABEL = /^(?:reason for leaving|supervisor|salary|motif de d[ée]part)\s*:/i;
const DUTIES_LABEL = /^((?:key )?(?:duties|responsibilities|tasks|achievements|t[âa]ches|missions?)(?: and responsibilities)?\s*:)\s*(.*)$/i;

/** A table's row of column names ("Period | Employer | Position"), not an entry. */
const COLUMN_NAME = /^(?:no\.?|period|year|dates?|duration|employer|company|organi[sz]ation|institution|school|position(?: held)?|job title|title|role|qualification|degree|award|location|duties|responsibilities|name|certificate)$/i;
const isHeaderRow = (line: string) => line.includes("|") && line.split("|").every((cell) => !cell.trim() || COLUMN_NAME.test(cell.trim()));

/**
 * A section with its labels taken off: each run of labelled lines becomes a
 * block of its own, the title first, then where, then when.
 */
function withoutLabels(lines: readonly string[]): string[] {
  const out: string[] = [];
  let fields: { at: number; value: string }[] = [];
  const flush = () => {
    if (fields.length > 0) out.push("", ...fields.toSorted((a, b) => a.at - b.at).map((field) => field.value).filter(Boolean));
    fields = [];
  };
  for (const line of lines) {
    if (isHeaderRow(line)) continue;
    const plain = line.replace(BULLET, "");
    const at = FIELD_LABELS.findIndex((label) => label.test(plain));
    if (at >= 0) {
      // The same label again starts the next one.
      if (fields.some((field) => field.at === at)) flush();
      fields.push({ at, value: plain.replace(FIELD_LABELS[at]!, "").trim() });
      continue;
    }
    if (!line && fields.length > 0) continue;
    flush();
    if (DROPPED_LABEL.test(plain)) continue;
    const duties = DUTIES_LABEL.exec(plain);
    if (duties) out.push(duties[1]!, ...(duties[2] ? [duties[2]] : []));
    else out.push(line);
  }
  flush();
  return out;
}

type Role = { head: string[]; bullets: string[]; skills: string[] };

/** A section's lines as its roles: each one's heading lines, its bullets and what it used. */
function roles(lines: readonly string[]): Role[] {
  const found: Role[] = [];
  let role: Role | null = null;
  let body = false;
  let blank = false;
  /** Whether the next lines that could head a role give dates. */
  const datedSoon = (from: number) => {
    for (let index = from, seen = 0; index < lines.length && seen < 3; index++) {
      const line = lines[index];
      if (!line) continue;
      if (!couldHead(line)) return false;
      if (spanIn(line)) return true;
      seen++;
    }
    return false;
  };
  for (const [index, line] of lines.entries()) {
    if (!line) {
      blank = true;
      continue;
    }
    const start = (): Role => {
      const next: Role = { head: [line], bullets: [], skills: [] };
      found.push(next);
      body = false;
      return next;
    };
    const dated = !BULLET.test(line) && spanIn(line) !== null;
    if (!role) role = start();
    else if (TECH_LINE.test(line)) {
      role.skills.push(...techNames(line));
      body = true;
    } else if (SUBHEADING.test(line)) body = true;
    else if (BULLET.test(line)) {
      role.bullets.push(line.replace(BULLET, "").trim());
      body = true;
    } else if (body) {
      const last = role.bullets.at(-1);
      // A bullet's line that ran over, in a file without the page's layout.
      if (last !== undefined && !blank && !DID.test(line) && (/^\p{Ll}/u.test(line) || (!/[.!?:]$/.test(last) && !datedSoon(index)))) role.bullets[role.bullets.length - 1] += ` ${line}`;
      else if (couldHead(line) && (datedSoon(index) || blank)) role = start();
      else role.bullets.push(line);
    } else if (dated && role.head.some((head) => spanIn(head))) role = start();
    else if (couldHead(line) || dated) role.head.push(line);
    else {
      // A sentence under the heading: what was done there, written without a mark.
      role.bullets.push(line);
      body = true;
    }
    blank = false;
  }
  return found;
}

/** A role's heading lines as its title, employer, place and dates. */
function headOf(head: readonly string[]): { role: string; company: string; location: string; descriptor: string; span: Span } {
  let span = NO_SPAN;
  let place = "";
  let mode = "";
  const parts: string[] = [];
  for (const line of head) {
    const dated = span === NO_SPAN ? spanIn(line) : null;
    if (dated) span = dated.span;
    let rest = dated ? dated.rest : line;
    const working = WORK_MODE.exec(rest);
    if (working) {
      mode ||= working[1][0].toUpperCase() + working[1].slice(1).toLowerCase();
      rest = tidy(rest.replace(working[0], " "));
    }
    for (const chunk of rest.split(/\s*\|\s*|\s+[—–-]\s+|\s+at\s+|\s+chez\s+|\s+@\s+|\s{2,}/).map(tidy).filter(Boolean)) {
      const whole = placeOf(chunk);
      if (whole) {
        place ||= placeText(whole);
        continue;
      }
      // "Software Engineer, Acme Ltd, Kigali, Rwanda" or "Nurse, Lake Clinic, Musanze": the place is at the end.
      const pieces = chunk.split(/\s*,\s*/).filter(Boolean);
      const two = pieces.length > 2 ? placeOf(pieces.slice(-2).join(", ")) : null;
      const at = two?.city ? two : pieces.length > 1 ? placeOf(pieces.at(-1)!) : null;
      if (at) {
        place ||= placeText(at);
        pieces.splice(at === two ? -2 : -1);
      }
      parts.push(...pieces);
    }
  }
  const named = parts.findIndex(isRole);
  const title = named >= 0 ? parts.splice(named, 1)[0] : (parts.shift() ?? "");
  const company = parts.shift() ?? "";
  const location = place && mode ? `${place} (${mode})` : place || mode;
  return { role: titleCase(title), company, location, descriptor: parts.join(", "), span };
}

/** Every item of a list: "React, Go; Docker • Git". */
function skillNames(text: string): string[] {
  const names = text
    // Not inside brackets: "Office (Word, Excel)" is one.
    .split(/\s*[,;|•·●](?![^()]*\))\s*|\s{3,}/)
    .map((item) => tidy(item.replace(BULLET, "").replace(/\s*\.$/, "")))
    .filter((name) => name && name.length <= 60 && !/^(?:and|etc)$/i.test(name));
  return [...new Set(names)];
}

/** What a "Tech Skills: …" line names; its closing "A and B" is two. */
const techNames = (line: string) => skillNames(line.replace(TECH_LINE, "").replace(/(,[^,]*?)\s+and\s+([^,]+)$/, "$1, $2"));

/** The skills, with the group each was listed under ("Backend: …"). */
function skillsOf(lines: readonly string[]): ImportedProfile["skills"] {
  const lists: { group: string; text: string }[] = [];
  for (const block of blocks(lines)) {
    let open: { group: string; text: string } | null = null;
    for (const raw of block) {
      const line = raw.replace(BULLET, "").trim();
      const labelled = /^([^:|,]{1,40}):\s*(.*)$/.exec(line);
      if (labelled) {
        open = { group: labelled[1].trim(), text: labelled[2] };
        lists.push(open);
      } else if (open && !BULLET.test(raw)) open.text = `${open.text} ${line}`;
      else lists.push({ group: "", text: line });
    }
  }
  const skills = new Map<string, ImportedProfile["skills"][number]>();
  // A spoken language listed among the skills is read as a language (languagesOf), not a skill.
  const spoken = (name: string) => name.split(/\s+(?:and|et|&)\s+/i).every((part) => KNOWN_LANGUAGES.test(part.replace(/\s*[(:–—-].*$/, "")));
  for (const { group, text } of lists) for (const name of skillNames(text)) if (!spoken(name) && !skills.has(name.toLowerCase())) skills.set(name.toLowerCase(), { name, found: true, group });
  return [...skills.values()];
}

const LEVELS: readonly [RegExp, LanguageLevel][] = [
  [/\b(?:native|mother tongue|first language|langue maternelle|maternelle)\b/i, LanguageLevel.NATIVE],
  [/\bc2\b|\b(?:bilingual|bilingue|full professional|mastery|excellent)\b/i, LanguageLevel.C2],
  [/\bc1\b|\b(?:fluent(?:ly)?|advanced|proficient|courant|very good)\b/i, LanguageLevel.C1],
  [/\bb2\b|\b(?:upper[- ]intermediate|professional working|good)\b/i, LanguageLevel.B2],
  [/\bb1\b|\b(?:intermediate|interm[ée]diaire|conversational|working|fair)\b/i, LanguageLevel.B1],
  [/\ba2\b|\b(?:elementary|basic|limited|notions)\b/i, LanguageLevel.A2],
  [/\ba1\b|\b(?:beginner|d[ée]butant)\b/i, LanguageLevel.A1],
];

/** "Kinyarwanda Native", "English: Fluent", "French (basic)": only real languages, or a name with a level. */
function languagesOf(lines: readonly string[]): ImportedProfile["languages"] {
  const found: ImportedProfile["languages"] = [];
  for (const raw of lines) {
    for (const item of raw.replace(BULLET, "").replace(/^[^:]*\b(?:languages?|langues)\s*:\s*/i, "").split(/\s*[,;•·]\s*(?=\p{Lu})|\s+(?:and|et|&)\s+(?=\p{Lu})/u)) {
      // The name, then whatever says how well: "Kinyarwanda Native", "English: C1".
      const match = /^(\p{L}+(?: language)?)(?![\p{L}])\s*(?:[:(|–—-]\s*)?(.*)$/iu.exec(item.trim());
      if (!match) continue;
      const [, name, said] = match;
      const level = LEVELS.find(([pattern]) => pattern.test(said));
      if (KNOWN_LANGUAGES.test(name) && !found.some((entry) => entry.name.toLowerCase() === name.toLowerCase()))
        found.push({ name: titleCase(name), level: level?.[1] ?? LanguageLevel.B2, levelGiven: Boolean(level) });
    }
  }
  return found;
}

/** A link with https:// when it has none. */
const withScheme = (url: string) => (/^https?:\/\//i.test(url) ? url : `https://${url}`);

/** The first link in a text. */
function linkIn(text: string): string {
  const match = URL.exec(text.replace(new RegExp(EMAIL.source, "g"), " "));
  return match ? withScheme(match[0]) : "";
}

const UNVERIFIED = { unverified: [] as string[] };

function experienceOf(lines: readonly string[], volunteering: boolean): ImportedProfile["experience"] {
  return roles(withoutLabels(lines)).map(({ head, bullets, skills }) => {
    const { span, ...named } = headOf(head);
    return { ...named, volunteering, bullets: bullets.join("\n"), skills, ...span, ...UNVERIFIED };
  });
}

function educationOf(lines: readonly string[]): ImportedProfile["education"] {
  type Entry = { parts: string[]; notes: string[]; span: Span };
  const found: Entry[] = [];
  let entry: Entry | null = null;
  let blank = false;
    for (const line of withoutLabels(lines)) {
      if (!line) {
        blank = true;
        continue;
      }
      const dated = spanIn(line.replace(BULLET, ""));
      let rest = dated ? dated.rest : line.replace(BULLET, "").trim();
      // A place, on its own line or after the school.
      const trailing = /(?:^|[\s,|–—-])((?:\p{Lu}[\p{L}'-]+,\s*)\p{Lu}[\p{L}'-]+)$/u.exec(rest);
      if (trailing && placeOf(trailing[1])) rest = tidy(rest.slice(0, -trailing[1].length));
      const names = rest ? rest.split(/\s*\|\s*|\s+[—–-]\s+|,\s+/).map(tidy).filter((part) => part && !placeOf(part)) : [];
      const has = (pattern: RegExp) => entry?.parts.some((part) => pattern.test(part));
      const says = (pattern: RegExp) => names.some((name) => pattern.test(name));
      // The next one starts where a second school, degree or date would, or after a blank line once both are known.
      const next: boolean =
        !entry || (names.length > 0 && ((says(DEGREE) && has(DEGREE)) || (says(SCHOOL) && has(SCHOOL)) || (dated !== null && entry.span !== NO_SPAN) || (blank && !says(DEGREE) && !says(SCHOOL) && entry.parts.length > 0)));
      blank = false;
      if (!entry || next) {
        entry = { parts: [], notes: [], span: NO_SPAN };
        found.push(entry);
      }
      if (dated && entry.span === NO_SPAN) entry.span = dated.span;
      if (BULLET.test(line) || rest.length > 120) entry.notes.push(rest);
      else entry.parts.push(...names);
    }
  return found
    .filter((entry) => entry.parts.length > 0)
    .map(({ parts, notes, span }) => {
      const rest = [...parts];
      const take = (pattern: RegExp) => {
        const index = rest.findIndex((part) => pattern.test(part));
        return index >= 0 ? rest.splice(index, 1)[0] : undefined;
      };
      let school = take(SCHOOL);
      const degree = take(DEGREE) ?? rest.shift() ?? "";
      school ??= rest.shift() ?? "";
      return { degree, school, notes: [...rest, ...notes].join("\n"), ...span, ...UNVERIFIED };
    });
}

function projectsOf(lines: readonly string[]): ImportedProfile["projects"] {
  const found: { name: string; link: string; bullets: string[]; skills: string[]; span: Span }[] = [];
  /** "Name, Software Engineer.": a project's heading even straight after another's. */
  const titled = (line: string) => couldHead(line.replace(/\.$/, "")) && line.length <= 100 && line.includes(", ") && isRole(line.split(/,\s+/).at(-1)!);
  for (const block of blocks(lines)) {
    let project: (typeof found)[number] | null = null;
    let bulleted = false;
    for (const line of block) {
      const link = /^(?:link|url|website|demo|repo(?:sitory)?|github|live)\s*:\s*(\S+)/i.exec(line);
      if (link && project) {
        project.link ||= linkIn(link[1]) || "";
      } else if (TECH_LINE.test(line) && project) {
        project.skills.push(...techNames(line));
      } else if (BULLET.test(line) && project) {
        project.bullets.push(line.replace(BULLET, "").trim());
        bulleted = true;
      } else if (!project || (bulleted && couldHead(line)) || titled(line)) {
        // A year inside the name ("Congress 2026") is part of it; dates come as a range or at the end.
        const given = spanIn(line);
        const dated = given && (given.span.startYear !== null || /[(|,–—-]\s*(?:\p{L}+\.?\s+)?(?:19|20)\d{2}\)?\.?$/u.test(line)) ? given : null;
        const address = linkIn(line);
        // "Name, Software Engineer.": the name is what comes before the role in it.
        const parts = tidy((dated ? dated.rest : line).replace(BULLET, "").replace(URL, " ")).replace(/\.$/, "").split(/,\s+(?![^()]*\))/);
        if (parts.length > 1 && isRole(parts.at(-1)!)) parts.pop();
        project = { name: parts.join(", ") || address, link: address, bullets: [], skills: [], span: dated?.span ?? NO_SPAN };
        found.push(project);
        bulleted = false;
      } else project.bullets.push(line);
    }
  }
  return found.map(({ bullets, span, ...project }) => ({ ...project, bullets: bullets.join("\n"), ...span, ...UNVERIFIED }));
}

function certificationsOf(lines: readonly string[]): ImportedProfile["certifications"] {
  return lines.filter(Boolean).flatMap((raw) => {
    const line = raw.replace(BULLET, "").trim();
    const dated = spanIn(line);
    const rest = dated ? dated.rest : line;
    const [name, issuer] = rest.split(/\s+(?:by|from|[-–—|])\s+|\s*\|\s*|\s*,\s*|\s*\(\s*|\)\s*/).map(tidy).filter(Boolean);
    if (!name || /^(?:link|url)\b/i.test(name)) return [];
    return [
      {
        name,
        issuer: issuer ?? "",
        year: dated?.span.endYear ?? dated?.span.startYear ?? null,
        month: dated?.span.endMonth ?? dated?.span.startMonth ?? null,
        expiryYear: null,
        expiryMonth: null,
        credentialId: "",
        link: linkIn(line),
        ...UNVERIFIED,
      },
    ];
  });
}

/** Referees, a block each: a name, then what they are, where, and how to reach them. */
function referencesOf(lines: readonly string[]): ImportedProfile["references"] {
  // A numbered line or a title ("Mrs.") starts the next referee, with or without a blank line.
  const each = lines.flatMap((line) => (/^\s*(?:\d{1,2}[.)]\s|(?:mr|mrs|ms|dr|prof|eng|m|mme)\.?\s+\p{Lu})/iu.test(line) ? ["", line] : [line]));
  return blocks(each).flatMap((block) => {
    const [head = "", ...more] = block.map((line) => line.replace(BULLET, "").replace(/^(?:names?|nom)\s*:\s*/i, ""));
    const parts = [...head.split(/\s*\|\s*|,\s+/), ...more.flatMap((line) => line.split(/\s*\|\s*/))].map((part) => part.trim()).filter(Boolean);
    const [first = "", ...rest] = parts;
    const name = tidy(first.replace(/^\d+[.)]\s*/, ""));
    if (!/^[\p{L}][\p{L}' .-]+$/u.test(name) || /request|demande/i.test(name)) return [];
    let email = "";
    let phone = "";
    const words: string[] = [];
    for (const part of rest) {
      const address = EMAIL.exec(part)?.[0];
      const number = PHONE.exec(part.replace(EMAIL, " "))?.[0];
      if (address) email ||= address;
      if (number) phone ||= number.trim();
      if (!address && !number) words.push(...part.split(/,\s+/).map((word) => word.replace(/^(?:position|title|company|organi[sz]ation)\s*:\s*/i, "")));
    }
    return [{ name, relation: words[0] ?? "", company: words.slice(1).join(", "), email, phone, ...UNVERIFIED }];
  });
}

/** A line of personal details, never the headline or the summary. */
const CONTACT_LABEL = /^(?:email|e-mail|phone|tel|telephone|t[ée]l[ée]phone|mobile|address|adresse|residence|location|website|portfolio|date of birth|place of birth|date de naissance|dob|nationality|nationalit[ée]|gender|sex|sexe|marital status|[ée]tat civil|full names?|names?|nom)(?![\p{L}])/iu;

/** Name, contact details, headline and summary, from the top of the resume and its contact block. */
function basicsOf(top: readonly string[], contact: readonly string[], summaryLines: readonly string[], everything: string): ImportedProfile["basics"] {
  const basics: ImportedProfile["basics"] = {};
  // "Curriculum Vitae" at the head of the page names the document, not the person.
  const above = top.filter((line) => !/^(?:curriculum vitae|resume|r[ée]sum[ée]|cv)$/i.test(line));
  const lines = [...above, ...contact].filter(Boolean);
  const all = lines.join("\n");

  const email = (EMAIL.exec(all) ?? EMAIL.exec(everything))?.[0];
  if (email) basics.email = email;
  const linkedin = LINKEDIN.exec(all) ?? LINKEDIN.exec(everything);
  // The longest of its spellings: a link's address has all of it.
  const handle = [...everything.matchAll(new RegExp(LINKEDIN.source, "gi"))].map((match) => match[1] ?? match[2]).sort((a, b) => b.length - a.length)[0];
  if (linkedin && handle) basics.linkedin = `linkedin.com/in/${handle}`;

  let dob: string | undefined;
  let website = "";
  const sentences: string[] = [];
  const isContact = (line: string) => EMAIL.test(line) || LINKEDIN.test(line) || GITHUB.test(line) || CONTACT_LABEL.test(line) || (PHONE.test(line) && line.length <= 60);
  for (const line of lines) {
    const born = /(?:date of birth|dob|born|date de naissance)\s*[:\-]?\s*(.+)$/i.exec(line);
    if (born) {
      const day = /(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})/.exec(born[1]);
      if (day) dob = `${day[3]}-${day[2].padStart(2, "0")}-${day[1].padStart(2, "0")}`;
      continue;
    }
    if (line.length > 90) continue;
    for (const part of line.split(/\s*[|•·;]\s*|\s{2,}/)) {
      const piece = part.replace(/^(?:email|e-mail|phone(?: number)?|tel|telephone|t[ée]l[ée]phone|mobile|address|adresse|residence|location|web(?:site)?|portfolio|github|linkedin)(?:\s*:\s*|\s+)/i, "").trim();
      if (!piece || EMAIL.test(piece) || LINKEDIN.test(part)) continue;
      const number = PHONE.exec(piece)?.[0];
      if (number && number.replace(/\D/g, "").length >= 8 && !spanIn(piece)?.span.startYear) {
        basics.phone ||= number.trim();
        continue;
      }
      const place = placeOf(piece);
      if (place && !basics.country) {
        if (place.city) basics.city = place.city;
        basics.country = place.country;
        continue;
      }
      const link = URL.exec(piece)?.[0];
      if (link && !/github/i.test(part) && link.length >= piece.length - 12) website ||= withScheme(link);
    }
  }
  if (dob) basics.dob = dob;
  // A link to the person's own GitHub page says more than the words naming it.
  const github = /^https?:\/\/(?:www\.)?github\.com\/([\w-]+)\/?$/im.exec(everything) ?? GITHUB.exec(all);
  if (!website && github) website = `https://github.com/${github[1] ?? github[2]}`;
  if (website) basics.website = website;

  // The name: what "Names:" gives, else the first line that's two to five words with nothing but letters.
  const labelled = lines.flatMap((line) => /^(?:full names?|names?|nom complet|noms? et pr[ée]noms?)\s*:\s*(.+)$/i.exec(line)?.[1] ?? [])[0];
  const named = above.findIndex((line) => /^[\p{L}][\p{L}' .-]+$/u.test(line) && line.split(/\s+/).length >= 2 && line.split(/\s+/).length <= 5 && !headingOf(line));
  const name = labelled ?? (named >= 0 ? above[named] : "");
  if (name) basics.name = titleCase(name!.trim());

  // What's under the name: a short line is the headline, sentences are the summary.
  for (const block of blocks(above.slice(named + 1))) {
    const text = block.filter((line) => !isContact(line) && !placeOf(line) && !URL.test(line)).join(" ");
    if (!text) continue;
    if (!basics.headline && text.length <= 80 && !/[.!?]$|\b(?:and|with|in|of|the|a|an|to|for)$/i.test(text)) basics.headline = text;
    else if (text.length > 60) sentences.push(text);
  }
  const summary = [...sentences, ...blocks(summaryLines).map((block) => block.map((line) => line.replace(BULLET, "")).join(" "))].join("\n\n").trim();
  if (summary) basics.summary = summary;
  return basics;
}

/** An internship or training post, which doesn't count towards the years worked. */
const TRAINING = /\b(?:intern|internship|trainee|stagiaire|apprentice|attachment)\b/i;

/**
 * The levels the roles point to, to confirm in the preview: from the latest
 * job's title, else from the years worked. Null without a paid role to go by.
 */
function levelsOf(experience: ImportedProfile["experience"]): LevelRange | null {
  const paid = paidRoles(experience);
  const started = (entry: (typeof paid)[number]) => (entry.startYear ?? 0) * 12 + (entry.startMonth ?? 0);
  const latest = paid.toSorted((a, b) => Number(b.current) - Number(a.current) || started(b) - started(a))[0];
  if (!latest) return null;
  const title = latest.role;
  if (/\b(?:lead|head|director|chief|principal)\b/i.test(title)) return { from: "senior", to: "lead" };
  if (/\b(?:senior|sr)\b/i.test(title)) return { from: "senior", to: "senior" };
  const years = experienceMonths({ experience: paid.filter((entry) => !TRAINING.test(entry.role)) }, new Date()) / 12;
  if (years < 1) return TRAINING.test(title) ? { from: "intern", to: "junior" } : paid.some((entry) => entry.startYear !== null) ? { from: "junior", to: "junior" } : null;
  if (years < 3 || /\b(?:junior|jr)\b/i.test(title)) return { from: "junior", to: "mid" };
  return years < 7 ? { from: "mid", to: "senior" } : { from: "senior", to: "lead" };
}

/** A resume's text as a profile, for the import's preview. */
export function readResumeWithoutAi(text: string): ImportedProfile {
  const lines = text
    .replace(/\r\n?/g, "\n")
    .split("\n")
    // Markdown's marks off: "### Data Analyst" and "**Skills**" read as their words.
    .map((line) => line.replace(/^\s*#{1,6}\s+/, "").replace(/\*\*|__/g, "").trim())
    .map((line) => (/^[-=_*]{3,}$/.test(line) ? "" : line));

  // The sections, in order; what comes before the first heading is the top: name and contact details.
  const top: string[] = [];
  const sections: { section: ResumeSection; lines: string[] }[] = [];
  for (const line of lines) {
    const heading = headingOf(line);
    // "Languages:" among the skills is a group's label, not the section.
    const label = sections.at(-1)?.section === "skills" && line.endsWith(":") && line !== line.toUpperCase();
    if (heading && !label) sections.push({ section: heading, lines: [] });
    else if (sections.length === 0) top.push(line);
    else sections.at(-1)!.lines.push(line);
  }
  const of = (section: ResumeSection) => sections.filter((entry) => entry.section === section).flatMap((entry) => ["", ...entry.lines]);

  const experience = [...experienceOf(of("experience"), false), ...experienceOf(of("volunteering"), true)];
  const basics = basicsOf(top, of("contact"), of("summary"), text);
  // Without a headline of its own, the job held now or last heads the resume.
  const latest = experience.find((entry) => entry.current && !entry.volunteering) ?? experience.find((entry) => !entry.volunteering);
  if (!basics.headline && latest?.role) basics.headline = latest.role;

  const skills = skillsOf(of("skills"));
  const projects = projectsOf(of("projects"));
  // What a role or project used is a skill too, under the name the skills list gives it ("React.js" is "React").
  const key = (name: string) => name.toLowerCase().replace(/\.?js$/, "").replace(/[^\p{L}\p{N}+#]/gu, "");
  const known = new Map(skills.map((skill) => [key(skill.name), skill.name]));
  const others = skills.find((skill) => /^others?$/i.test(skill.group))?.group ?? "";
  for (const entry of [...experience, ...projects]) {
    entry.skills = entry.skills.map((name) => {
      const listed = known.get(key(name));
      if (listed) return listed;
      skills.push({ name, found: true, group: others });
      known.set(key(name), name);
      return name;
    });
  }

  return {
    basics,
    skills,
    // Also a "Languages:" line elsewhere, as among the skills; only real languages are taken.
    languages: languagesOf([...of("languages"), ...lines.filter((line) => /^(?:spoken )?(?:languages?|langues)\s*:/i.test(line.replace(BULLET, ""))), ...of("skills")]),
    experience,
    projects,
    education: educationOf(of("education")),
    certifications: certificationsOf(of("certifications")),
    publications: of("publications")
      .filter(Boolean)
      .map((line) => ({ citation: line.replace(BULLET, "").trim(), link: linkIn(line), ...UNVERIFIED })),
    references: referencesOf(of("references")),
    leftOut: [],
    levels: levelsOf(experience),
  };
}
