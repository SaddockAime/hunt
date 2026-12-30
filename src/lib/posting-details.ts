// hunt: the company, role and place of a pasted posting, read without AI, to
// start the "Without AI" boxes with. Rules, so it only says what a posting
// plainly says ("Job Title: …", "Acme: Field Officer", "Acme is hiring a …");
// the person checks the boxes before anything is made. Pure.

import { ROLE_WORD } from "./role-words";

export type PostingDetails = { company: string; role: string; location: string };

const LABELS = {
  role: "job title|job position|position title|position|post title|post|role|title|vacancy|intitule du poste|poste",
  company: "company name|company|organi[sz]ation|employer|hiring organi[sz]ation|institution|entreprise|societe|employeur",
  location: "job location|work location|location|duty station|lieu de travail|lieu",
};

/** A heading that announces a job, before or instead of its title. */
const ANNOUNCEMENT = /^(?:(?:job|position) (?:vacancy|announcement|opening|advert(?:isement)?|title)|vacancy(?: announcement)?|we(?:'|’| a)re hiring|(?:now )?hiring|job|offre d'emploi|avis de recrutement)\s*(?:[:–—-]|!)?\s*/i;
/** "Acme is hiring a Field Officer", "Acme seeks an Accountant". */
const HIRING =
  /(?:^|[.!?]\s+)([\p{Lu}][\p{L}\p{N}&'’.-]*(?: [\p{Lu}&(][\p{L}\p{N}&'’.)-]*){0,5})(?:\s*\([^)]*\))? (?:is (?:currently |now )?(?:hiring|looking for|seeking|recruiting)|seeks|wishes to recruit|is (?:inviting|accepting) applications? for)(?: an?| the)?(?: position of)? ([^.,;:!?()\n]{3,80})/u;
/** "We are looking for a Driver". */
const WANTED = /\b(?:we(?: are|'re|’re) (?:hiring|looking for|seeking|recruiting)|looking to (?:hire|recruit))(?: an?)?(?: (?:highly )?(?:motivated|skilled|experienced|talented|dynamic|qualified))* ([^.,;:!?()\n]{3,80})/i;
/** What isn't a company's name, though it starts a sentence. */
const NOT_A_COMPANY = /^(?:we|our|the (?:company|organi[sz]ation|team|client|successful)|this|who|it|he|she|they|position|job|role)\b/i;
/** Where a role's words stop in a sentence. */
const AFTER_ROLE = /\s+(?:to|who|with|for|in|at|based|on|that|and (?:we|you)|position|role)\b.*$/i;

const plain = (line: string) => line.normalize("NFKD").replace(/\p{M}/gu, "");
/** A value as it fits a box: without list marks, emphasis or a closing full stop. */
const clean = (value: string) =>
  value
    .replace(/\*+|__/g, "")
    .replace(/^[\s\-•·|:–—]+|[\s|:;,.–—-]+$/g, "")
    .trim();
const fits = (value: string, max = 90) => value.length >= 2 && value.length <= max && !/https?:|@/.test(value);
/** Whether a line could be a job's title by itself. */
const isTitle = (line: string) => fits(line) && line.split(/\s+/).length <= 10 && ROLE_WORD.test(line) && !/[.!?]$|^(?:we|you|our|the|this|as|a|an)\b/i.test(line);

/** The value after a label ("Duty Station: Kigali"), on its line or, when that's empty, the next. */
function labelled(lines: readonly string[], labels: string): string {
  const label = new RegExp(`^[\\s*•·-]*(?:${labels})\\s*\\**\\s*(?::|\\s[–—-]\\s)[\\s*]*(.*)$`, "i");
  for (const [at, line] of lines.entries()) {
    const found = label.exec(plain(line));
    if (!found) continue;
    // The value as written, accents and all.
    const value = clean(found[1] ? line.slice(line.length - found[1].length) : (lines[at + 1] ?? ""));
    if (fits(value)) return value;
  }
  return "";
}

/** The first line as "Company: Title", as Jobs and a fetched page write it, or "Title at Company". */
function headline(line: string): Partial<PostingDetails> {
  const text = clean(line.replace(ANNOUNCEMENT, ""));
  const colon = /^([^:]{2,60}):\s+(.{3,100})$/.exec(text);
  if (colon && ROLE_WORD.test(colon[2]!)) return { company: clean(colon[1]!), role: clean(colon[2]!) };
  const at = /^(.{3,70}?)\s+(?:at|@|chez)\s+([\p{Lu}\p{N}].{1,60})$/u.exec(text);
  if (at && isTitle(at[1]!)) return { company: clean(at[2]!), role: clean(at[1]!) };
  return isTitle(text) ? { role: text } : {};
}

export function readPostingDetails(posting: string): PostingDetails {
  const lines = posting
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
  const top = lines.slice(0, 8);
  // The first of the top lines that names the job; "JOB ANNOUNCEMENT" alone names none.
  const head = top.map(headline).find((found) => found.role) ?? {};
  const text = lines.join("\n");
  const hiring = HIRING.exec(text);
  const hirer = hiring && !NOT_A_COMPANY.test(hiring[1]!) ? clean(hiring[1]!) : "";
  const wanted = [hirer ? (hiring![2] ?? "") : "", WANTED.exec(text)?.[1] ?? ""]
    .map((value) => clean(value.replace(AFTER_ROLE, "")))
    .find((value) => fits(value, 60) && ROLE_WORD.test(value));
  return {
    company: labelled(lines, LABELS.company) || head.company || hirer,
    role: labelled(lines, LABELS.role) || head.role || wanted || "",
    location: labelled(lines, LABELS.location),
  };
}
