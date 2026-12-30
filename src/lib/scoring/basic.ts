import { SYNONYMS } from "@/lib/demand-count";
import { experienceMonths, paidRoles, type ProfileData } from "@/lib/profile";
import type { ProfileLevel } from "@/lib/profile-levels";

import type { FactorAnswers, LocationFit, RequirementAnswer, SeniorityFit } from "./factors";
import { postingLines } from "./posting-lines";
import { EDUCATION_LEVELS, EXTRA_LEVELS, levelAnswer, WORK_LEVELS, type ScoringPosting, type ScoringProfile } from "./questions";

// The basic match (hunt, B5): the engine's six factors answered in code,
// from the words the posting and the profile share. Free, instant and
// private: nothing leaves the computer and no AI is asked. It reads English
// best, with a few French words; it can't read between the lines, so the
// AI scorers stay the better judges. Pure, for the tests and the server.

/** Kept with each score it gives, like an AI prompt's version. */
export const BASIC_SCORER_VERSION = "hunt-basic@3";

/** Lines past this many aren't read as requirements; long postings repeat themselves. */
const MAX_REQUIREMENTS = 15;
/** Shorter than this, the posting says too little to judge. */
const THIN_LENGTH = 300;

/** Lowercase, without accents, punctuation kept only where it tells skills apart (C++, C#, CI/CD). */
export function plainText(text: string): string {
  return text
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}+#/]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** The spellings a skill can have in a posting: as written, and every synonym of it ("AWS" and "Amazon Web Services"). */
export function skillSpellings(name: string): string[] {
  const plain = plainText(name);
  if (!plain) return [];
  const key = SYNONYMS[plain] ?? plain;
  const spellings = new Set([plain, key]);
  for (const [spelling, meaning] of Object.entries(SYNONYMS)) if (meaning === key) spellings.add(spelling);
  return [...spellings];
}

/** Whether a phrase is in the text as whole words; the text is plain and padded with spaces. */
const mentions = (padded: string, phrase: string) => padded.includes(` ${phrase} `);
/** The text plain and padded, twice: with slashes kept ("ci/cd") and as spaces ("react/node"). */
const padded = (text: string) => {
  const plain = plainText(text);
  return ` ${plain} ${plain.replace(/\//g, " ")} `;
};

/** Skills spelled like everyday words ("go through", "access to", "excel at"). */
const WORD_SKILLS = new Set(["go", "r", "c", "excel", "word", "access", "express", "spring", "swift"]);

/**
 * Such a name written as one: in its own capitals, not part of another word
 * ("R&D", "go-to"), and not the verb that opens a sentence ("Excel at …").
 */
function writtenAsName(name: string): (line: string) => boolean {
  const verb = new RegExp(String.raw`(?:^\s*(?:[-*•]\s*)?|[.!?]\s+)${name}\s+(?!(?:and|or|developer|engineer|programming|language|experience|skills|spreadsheets)\b)(?=\p{Ll})`, "gu");
  const word = new RegExp(String.raw`(?<![\p{L}\p{N}&-])${name}(?![\p{L}\p{N}&#+'-])`, "u");
  return (line) => word.test(line.replace(verb, " "));
}

/** Whether a line names a skill, in any of its spellings. */
export function skillMatcher(name: string): (line: string) => boolean {
  const word = plainText(name);
  const written = WORD_SKILLS.has(word) ? writtenAsName(name.trim()) : null;
  const spellings = skillSpellings(name).filter((spelling) => !written || spelling !== word);
  return (line) => (written?.(line) ?? false) || spellings.some((spelling) => mentions(padded(line), spelling));
}

/** A line about speaking a language, not one that teaches or tests it. */
const LANGUAGE_CUE = /\b(fluen\w*|speak\w*|spoken|written|proficien\w*|command of|bilingual|native|mother tongue|maitrise\w*|courant\w*|parle\w*)\b/;
/** A line this short that names a language asks for it ("English and Kinyarwanda"). */
const LANGUAGE_LINE_WORDS = 8;

/** Words that say a line is a requirement. Accents are gone before these are matched. */
const REQUIREMENT_CUE =
  /\b(must|required?|requirements?|need|needs|experience[ds]?|knowledge|proficien\w*|familiar\w*|fluen\w*|degree|bachelor\w*|masters?|phd|diploma|certifi\w*|qualifi\w*|years?|ability|able to|skills?|expertise|understanding|background|you have|you bring|strong|solid|hands on|exige\w*|requis\w*|experiences?|connaissances?|maitrise\w*|diplome\w*|competences?|ans)\b/;
/** Words that make a requirement a must-have; without one it counts as a nice-to-have, which can't cap the score. */
const MUST_CUE = /\b(must|required|mandatory|essential|minimum|at least|exige\w*|requis\w*|obligatoire\w*|indispensable)\b/;
/** Words that make it a nice-to-have, whatever else it says. */
const NICE_CUE = /\b(nice to have|a plus|bonus|preferred|preferably|ideally|desirable|advantage\w*|atout|souhait\w*|apprecie\w*|un plus)\b/;
/** Lines about what the employer gives, not what it asks. */
const OFFER_CUE =
  /\b(we offer|we provide|we cover|we pay|we give|we ll give|you ll get|you will get|you get|we support|benefits?|perks?|salary|compensation|stipend|allowance|vacation|holidays?|paid time off|pto|leave|insurance|health ?care|wellness|pension|bonus scheme|equity|stock options?|coaching|mentorship|freedom to|opportunit(?:y|ies) to|chance to|budget for|learning budget|flexible (?:hours|working|schedule)|equal opportunit\w*|send (?:us )?(?:your|a) (?:updated |latest |recent )?(?:cv|resume|application|portfolio)|to apply|how to apply|apply (?:now|here|via|through|by|online|with)|applications? (?:close|deadline)|deadline|nous offrons|avantages)\b/;
/** A heading the source wrapped in emphasis ("*Required Skills & Experience*"), or a short title-case line naming a section. */
const EMPHASIS_HEADING = /^(?:\*[^*]+\*|_[^_]+_)$/;
const SECTION_WORD = /\b(skills?|experience|requirements?|qualifications?|responsibilit\w*|duties|about|benefits?|profile|role|you|us|offer)\b/i;
function isHeading(line: string): boolean {
  if (EMPHASIS_HEADING.test(line.trim())) return true;
  const words = line.trim().split(/\s+/);
  return words.length >= 2 && words.length <= 6 && !/[,.;]/.test(line) && words.every((word) => /^[\p{Lu}&/(-]/u.test(word) || /^(?:and|of|the|to|for|a|we|you)$/.test(word)) && SECTION_WORD.test(line);
}
/** A line that says what the job does ("Help ensure systems stay up to date"), not what it asks: never a must-have. */
const DUTY_START =
  /^(help|ensure|build|develop|design|maintain|collaborate|work|work closely|work with|participate|support|write|implement|create|deliver|own|drive|contribute|assist|manage|lead|monitor|troubleshoot|document|review|deploy|integrate|improve|optimi[sz]e|partner|coordinate|research|analy[sz]e|prepare|provide|perform|take|keep|be responsible|you will|you ll)\b/;
/** Soft skills code can't judge from a profile; they'd only ever count as missing. */
const SOFT_SKILL =
  /\b(communicat\w*|team ?player|teamwork|collaborat\w*|interpersonal|curious|curiosity|hungry|eager|passion\w*|motivated|self starter|proactive|attention to detail|detail oriented|problem solv\w*|critical think\w*|adaptab\w*|flexib\w*|ownership|organi[sz]ed|organi[sz]ational|time management|work ethic|positive attitude|growth mindset|willing\w* to learn|fast learner|quick learner|creative|creativity|empath\w*|integrity|reliab\w*|independen\w*|autonom\w*)\b/;
const DEGREE_CUE = /\b(degree|bachelor\w*|masters?|msc|mba|phd|doctorate|diploma|university|graduate|licence|diplome\w*|bac \d)\b/;
const HIGHER_DEGREE_CUE = /\b(masters?|msc|mba|phd|doctorate)\b/;
const YEARS = /\b(\d{1,2})\s*\+?\s*(?:or more\s+)?(?:years?|yrs|ans)\b/;

/** Words too common to say two texts are about the same thing. */
const STOPWORDS = new Set(
  (
    "about above after again also among and any are around based because been before being between both but can could each either etc every " +
    "for from have having her here his how including into its just like make more most much must not only other our over per same " +
    "should some such than that the their them then there these they this those through under using very via was well were what when where " +
    "which while who will with within without work working would year years you your yours " +
    "ability able abilities background competence competences experience experienced expertise familiar familiarity good great knowledge " +
    "ideally minimum preferred proficiency proficient required requirement requirements skill skills solid strong understanding excellent " +
    "avec dans des les pour une sur aux ces est sont nous vous votre"
  ).split(" "),
);

/** The words of a text that say what it's about. */
const contentWords = (text: string) => plainText(text).split(" ").filter((word) => word.length >= 3 && !STOPWORDS.has(word) && !/^\d+$/.test(word));

/** A profile's levels from intern to lead, and a job title's level by its words; null when the title doesn't say. */
const LEVEL_ORDER: readonly ProfileLevel[] = ["intern", "junior", "mid", "senior", "lead"];
const TITLE_LEVELS: readonly { level: ProfileLevel; cue: RegExp }[] = [
  { level: "intern", cue: /\b(intern|internship|trainee|stagiaire|stage|apprentice\w*|attachment)\b/ },
  { level: "lead", cue: /\b(lead|principal|head|director|chief|vp|vice president)\b/ },
  { level: "senior", cue: /\b(senior|sr|experienced)\b/ },
  { level: "junior", cue: /\b(junior|jr|entry level|entry|graduate|assistant)\b/ },
];

/** The level of a job's title, or from the years it asks for; null when neither says. */
function jobLevel(title: string, yearsAsked: number | null): ProfileLevel | null {
  const plain = ` ${plainText(title)} `;
  const found = TITLE_LEVELS.find(({ cue }) => cue.test(plain));
  if (found) return found.level;
  if (yearsAsked === null) return null;
  return yearsAsked >= 8 ? "lead" : yearsAsked >= 5 ? "senior" : yearsAsked >= 2 ? "mid" : "junior";
}

const SENIORITY_REASON: Record<SeniorityFit, string> = {
  "far-below": "is far below the levels this profile is for",
  below: "is a step below the levels this profile is for",
  fits: "is within the levels this profile is for",
  above: "is a step above the levels this profile is for",
  "far-above": "is far above the levels this profile is for",
};

const FIT_ORDER: readonly SeniorityFit[] = ["far-below", "below", "fits", "above", "far-above"];

function seniorityAnswer(title: string, yearsAsked: number | null, { data, levels }: ScoringProfile, today: Date): FactorAnswers["seniority"] {
  const level = jobLevel(title, yearsAsked);
  let fit: SeniorityFit = "fits";
  if (level) {
    const at = LEVEL_ORDER.indexOf(level);
    const from = LEVEL_ORDER.indexOf(levels.from);
    const to = LEVEL_ORDER.indexOf(levels.to);
    const gap = at < from ? at - from : at > to ? at - to : 0;
    fit = gap <= -2 ? "far-below" : gap === -1 ? "below" : gap === 0 ? "fits" : gap === 1 ? "above" : "far-above";
  }
  // Years asked for beyond the years worked push it up, whatever the title says.
  const years = experienceMonths(data, today) / 12;
  const short = yearsAsked === null ? 0 : yearsAsked - years;
  const byYears: SeniorityFit = short > 4 ? "far-above" : short > 1 ? "above" : "fits";
  if (FIT_ORDER.indexOf(byYears) > FIT_ORDER.indexOf(fit) && FIT_ORDER.indexOf(fit) >= FIT_ORDER.indexOf("fits")) fit = byYears;
  if (!level && yearsAsked === null) return { fit, reason: "The title doesn't say its level, so it's taken as within yours." };
  const what = level ? `The title reads as ${level === "mid" ? "mid-level" : level}, which ${SENIORITY_REASON[fit]}` : `The role ${SENIORITY_REASON[fit]}`;
  const asked = yearsAsked === null ? "" : ` It asks for ${yearsAsked}+ years; you have about ${Math.round(years)}.`;
  return { fit, reason: `${what}.${asked}` };
}

function locationAnswer(posting: ScoringPosting, { data, workplace }: ScoringProfile): FactorAnswers["location"] {
  const place = ` ${plainText(posting.place)} `;
  const remote = posting.remote === true || /\b(remote|anywhere|worldwide|teletravail)\b/.test(place);
  const answer = (fit: LocationFit, reason: string) => ({ fit, reason });
  if (remote) {
    return workplace.modes.includes("REMOTE")
      ? answer("fits", "It's remote, and you work remotely. Check which countries the employer hires from.")
      : answer("stretch", "It's remote, and this profile is set to on-site or hybrid work.");
  }
  if (!place.trim()) return answer("stretch", "The posting doesn't say where the job is.");
  const homes = [data.basics.city, data.basics.country, ...workplace.otherPlaces, ...(workplace.relocate ? workplace.relocatePlaces : [])].map(plainText).filter(Boolean);
  const home = homes.find((name) => place.includes(` ${name} `));
  const onSite = workplace.modes.some((mode) => mode !== "REMOTE");
  if (home && onSite) return answer("fits", `It's in ${posting.place.trim()}, where you can work.`);
  if (home) return answer("stretch", `It's in ${posting.place.trim()}, and this profile is set to remote work only.`);
  if (workplace.relocate && workplace.relocatePlaces.length === 0) return answer("stretch", `It's in ${posting.place.trim()}: you'd have to move, which you're open to.`);
  // Only a posting that says it isn't remote is ruled out; places are written too many ways to be sure otherwise.
  if (posting.remote === false) return answer("cannot", `It's in ${posting.place.trim()}, on-site, away from where you work.`);
  return answer("stretch", `It's in ${posting.place.trim()}, away from where you work, unless it's remote.`);
}

/** What the profile shows, as plain padded text and its content words. */
function profileText(data: ProfileData) {
  const paid = paidRoles(data.experience);
  const texts = [
    data.basics.headline,
    data.basics.summary,
    ...data.experience.flatMap((entry) => [entry.role, entry.descriptor, entry.bullets]),
    ...data.projects.flatMap((entry) => [entry.name, entry.bullets]),
    ...data.education.flatMap((entry) => [entry.degree, entry.notes]),
    ...data.certifications.map((entry) => entry.name),
    ...data.customSections.flatMap((section) => section.items.flatMap((item) => [item.title, item.subtitle, item.details])),
    ...data.facts.map((fact) => fact.text),
  ];
  return { words: new Set(texts.flatMap(contentWords)), paid };
}

/** Each skill and language of the profile, with how to find it in a line. */
function profileTerms(data: ProfileData) {
  const term = (name: string, language: boolean) => ({ name: name.trim(), language, in: skillMatcher(name) });
  return [...data.skills.map((skill) => term(skill.name, false)), ...data.languages.map((language) => term(language.name, true))].filter((entry) => entry.name);
}

type Term = ReturnType<typeof profileTerms>[number];

/** One line as a requirement, judged; null when it isn't one. */
function requirementOf(line: string, terms: readonly Term[], words: ReadonlySet<string>, years: number, data: ProfileData): RequirementAnswer | null {
  const text = padded(line);
  if (OFFER_CUE.test(text) || isHeading(line)) return null;
  const aboutSpeaking = LANGUAGE_CUE.test(text) || line.split(/\s+/).length <= LANGUAGE_LINE_WORDS;
  const skill = terms.find((term) => (!term.language || aboutSpeaking) && term.in(line));
  const cue = REQUIREMENT_CUE.test(text);
  if (!skill && !cue) return null;
  // Soft skills: neither covered nor missing, unless the line also names a hard skill.
  if (!skill && SOFT_SKILL.test(text) && !YEARS.test(text) && !DEGREE_CUE.test(text)) return null;
  const mustHave = MUST_CUE.test(text) && !NICE_CUE.test(text) && !DUTY_START.test(plainText(line));
  const of = (covered: boolean, evidence: string | null): RequirementAnswer => ({ text: line, mustHave, covered, evidence, ...(skill ? { skill: skill.name } : {}) });
  if (skill) return of(true, `Your profile lists “${skill.name}”.`);
  const lineWords = [...new Set(contentWords(line))];
  const shared = lineWords.filter((word) => words.has(word));
  const asked = YEARS.exec(text);
  if (asked) {
    // Years of what: "5+ years of product design" needs the design too, not only the years.
    const needed = Number(asked[1]);
    const about = lineWords.length === 0 || shared.length / lineWords.length >= 1 / 3;
    return of(years >= needed && about, years >= needed && about ? `About ${Math.round(years)} years of paid work.` : null);
  }
  if (DEGREE_CUE.test(text)) {
    const degrees = data.education.map((entry) => entry.degree).filter((degree) => degree.trim());
    const higher = !HIGHER_DEGREE_CUE.test(text) || degrees.some((degree) => HIGHER_DEGREE_CUE.test(` ${plainText(degree)} `));
    return of(degrees.length > 0 && higher, degrees.length > 0 && higher ? `Your education: ${degrees[0]}.` : null);
  }
  // Otherwise: most of what the line is about is somewhere in the profile.
  const covered = lineWords.length > 0 && shared.length >= 2 && shared.length / lineWords.length >= 0.5;
  return of(covered, covered ? `Your profile mentions ${shared.slice(0, 3).join(", ")}.` : null);
}

function workAnswer(title: string, paid: ProfileData["experience"], requirements: readonly RequirementAnswer[]) {
  const titleWords = new Set(contentWords(title));
  let best: { role: string; shared: string[] } | null = null;
  for (const entry of paid) {
    const shared = contentWords(entry.role).filter((word) => titleWords.has(word));
    if (shared.length > (best?.shared.length ?? 0)) best = { role: entry.role, shared: [...new Set(shared)] };
  }
  const share = best && titleWords.size > 0 ? best.shared.length / titleWords.size : 0;
  if (best && share >= 0.5) return levelAnswer(1, WORK_LEVELS, `Your role “${best.role}” matches this job's title.`);
  if (best) return levelAnswer(2 / 3, WORK_LEVELS, `Your role “${best.role}” shares “${best.shared.join("”, “")}” with this job's title.`);
  const skills = requirements.filter((requirement) => requirement.skill);
  if (paid.length === 0) return levelAnswer(0, WORK_LEVELS, "Your profile lists no paid work yet.");
  return levelAnswer(skills.length >= 2 ? 1 / 3 : 0, WORK_LEVELS);
}

function educationAnswer(description: string, data: ProfileData) {
  const text = padded(description);
  const degrees = data.education.map((entry) => entry.degree.trim()).filter(Boolean);
  if (!DEGREE_CUE.test(text)) return levelAnswer(1, EDUCATION_LEVELS, "The posting asks for no particular education.");
  if (degrees.length === 0) return levelAnswer(0, EDUCATION_LEVELS, "The posting asks for a degree, and your profile lists none.");
  if (HIGHER_DEGREE_CUE.test(text) && !degrees.some((degree) => HIGHER_DEGREE_CUE.test(` ${plainText(degree)} `)))
    return levelAnswer(0.5, EDUCATION_LEVELS, `The posting mentions a master's or higher; your profile lists ${degrees[0]}.`);
  return levelAnswer(1, EDUCATION_LEVELS, `The posting asks for a degree; your profile lists ${degrees[0]}.`);
}

function extraAnswer(postingWords: ReadonlySet<string>, terms: readonly Term[], description: string, data: ProfileData) {
  const items = [
    ...data.projects.map((entry) => ({ name: entry.name, text: `${entry.name} ${entry.bullets}` })),
    ...data.experience.filter((entry) => entry.volunteering).map((entry) => ({ name: entry.role, text: `${entry.role} ${entry.bullets}` })),
    ...data.certifications.map((entry) => ({ name: entry.name, text: entry.name })),
    ...data.publications.map((entry) => ({ name: "a publication", text: entry.citation })),
    ...data.customSections.filter((section) => section.countsAs === "EXTRA_ACTIVITIES").flatMap((section) => section.items.map((item) => ({ name: item.title, text: `${item.title} ${item.details}` }))),
  ].filter((item) => item.text.trim());
  if (items.length === 0) return levelAnswer(0, EXTRA_LEVELS);
  const lines = description.split("\n");
  const asked = terms.filter((term) => !term.language && lines.some(term.in));
  const related = items.filter((item) => {
    const itemLines = item.text.split("\n");
    return asked.some((term) => itemLines.some(term.in)) || contentWords(item.text).filter((word) => postingWords.has(word)).length >= 3;
  });
  if (related.length === 0) return levelAnswer(1 / 3, EXTRA_LEVELS);
  const names = related.slice(0, 2).map((item) => `“${item.name}”`).join(" and ");
  return levelAnswer(related.length >= 2 ? 1 : 2 / 3, EXTRA_LEVELS, `${names} relate${related.length === 1 ? "s" : ""} to what this job asks for.`);
}

/** The posting's requirements, each judged against the profile: "How you match" without AI. */
export function basicRequirements(description: string, data: ProfileData, today = new Date()): RequirementAnswer[] {
  const terms = profileTerms(data);
  const { words } = profileText(data);
  const years = experienceMonths(data, today) / 12;
  return postingLines(description.trim()).flatMap((line) => requirementOf(line, terms, words, years, data) ?? []).slice(0, MAX_REQUIREMENTS);
}

/** The six factors answered in code, for `addUp`. */
export function basicAnswers(posting: ScoringPosting, profile: ScoringProfile, today = new Date()): FactorAnswers {
  const { data } = profile;
  const description = posting.description.trim();
  const lines = postingLines(description);
  const terms = profileTerms(data);
  const { paid } = profileText(data);
  const requirements = basicRequirements(description, data, today);
  const yearsAsked = Math.max(...lines.map((line) => Number(YEARS.exec(padded(line))?.[1] ?? -1)));
  return {
    requirements,
    work: workAnswer(posting.title, paid, requirements),
    extra: extraAnswer(new Set(contentWords(`${posting.title} ${description}`)), terms, description, data),
    education: educationAnswer(description, data),
    seniority: seniorityAnswer(posting.title, yearsAsked >= 0 ? yearsAsked : null, profile, today),
    location: locationAnswer(posting, profile),
    thin: description.length < THIN_LENGTH || lines.length < 3,
  };
}
