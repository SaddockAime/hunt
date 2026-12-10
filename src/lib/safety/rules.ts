import { isBoardLink } from "@/lib/dedupe";
import { FREEMAIL } from "@/lib/free-mail";
import { domainOf, findEmails, htmlToText } from "@/lib/startups/text";

// hunt: warning signs in a posting, worked out on this computer from its own
// words and links, without AI and without asking anyone. It can't say a job
// is real: it says what to look at before applying. A sentence that says the
// opposite ("we never charge a fee") isn't counted.

type SafetyLevel = "danger" | "caution" | "good";
type SafetyFlag = { code: string; level: SafetyLevel; text: string; quote?: string };
/** scam: one danger sign. check: two or more cautions. clear: neither, which isn't a promise. */
export type SafetyVerdict = "scam" | "check" | "clear";
export type SafetyCheck = { verdict: SafetyVerdict; flags: SafetyFlag[] };

export type SafetyInput = {
  title: string;
  company: string;
  description: string;
  /** Where to read it or apply. */
  url: string;
  /** The portal's id, e.g. "RELIEFWEB". */
  source?: string;
  /** False when the portal sent only the start of the text, so "says too little" can't be told. */
  complete?: boolean;
  /** True when there's no company field to go by (pasted text, a page read from a link): its absence is no sign then. */
  unnamed?: boolean;
};

export const SAFETY_VERDICT_LABEL: Record<SafetyVerdict, string> = {
  scam: "Likely a scam",
  check: "Check before you apply",
  clear: "No warning signs found",
};

/** Under this many characters, a whole posting says too little to judge. */
const THIN_LENGTH = 300;
const QUOTE_LENGTH = 180;

/** Lowercase without accents, punctuation kept: what the cues are matched against. */
const flat = (text: string) =>
  text
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .replace(/[’‘]/g, "'")
    .toLowerCase();

/** The text's sentences and lines, as written. */
function sentences(text: string): string[] {
  return text
    .split(/\n+|(?<=[.!?])\s+(?=[\p{Lu}\d"“])/u)
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter((line) => line.length > 3);
}

const shorten = (line: string) => (line.length <= QUOTE_LENGTH ? line : `${line.slice(0, QUOTE_LENGTH - 1).trimEnd()}…`);

// A sentence that denies it, or says the employer pays: "No fee is charged at any stage", "training costs are covered".
const DENIES =
  /\b(no|not|never|without|none|don't|doesn't|won't|cannot|can't|free of charge|at no cost|beware|fraud\w*|scam\w*|aucun\w*|sans|jamais|gratuit\w*|ne\s+\w+\s+pas|n'\w+\s+pas)\b/;
const EMPLOYER_PAYS =
  /\b(cover(s|ed)?|reimburs\w+|sponsor(s|ed)?|waived|we pay|paid by (the |your )?(employer|company|organi[sz]ation|client)|pris(e)? en charge|rembours\w+|you will (be paid|receive)|vous recevrez)\b/;

// Money asked of the applicant.
const FEE_KIND =
  "(application|registration|processing|administrati(on|ve)|admin|training|visa|medical|placement|recruitment|interview|booking|commitment|security|clearance|onboarding|activation|membership|agent|agency|form)";
const ASKS_FEE = new RegExp(
  [
    `\\b${FEE_KIND}\\s+(fees?|charges?|deposit|payment)\\b`,
    "\\b(refundable|non-refundable)\\s+(fee|deposit|payment)\\b",
    "\\b(pay|send|deposit|transfer)\\b.{0,40}\\b(fees?|deposit)\\b.{0,60}\\b(to|before|for)\\b.{0,30}\\b(apply|appl\\w+|register|regist\\w+|interview|shortlist\\w*|process\\w*|secure|confirm)\\b",
    "\\b(buy|purchase)\\b.{0,30}\\b(starter kit|training (kit|materials?)|uniform|equipment|laptop|software licen[cs]e)\\b",
    "\\bfrais\\s+(d'|de\\s+)?(inscription|dossier|traitement|formation|visa|candidature|recrutement|placement)\\b",
    "\\b(payer|verser|envoyer)\\b.{0,40}\\b(frais|caution|somme|montant)\\b",
  ].join("|"),
);

// Things no employer needs before an interview.
const ASKS_SECRETS =
  /\b(bank (account )?(details|number|information|login)|account (number|pin)|atm (card|pin)|card (number|details)|credit card|debit card|cvv|otp|one[- ]time (code|password|pin)|verification code|online banking|coordonnees bancaires|numero de (compte|carte)|code (de verification|pin))\b/;
const ASKS_FOR = /\b(send|submit|provide|share|give|enter|forward|attach|envoy\w+|fourni\w+|communiqu\w+|transmett\w+)\b/;

// Ways of paying that can't be taken back.
const PAY_METHOD = /\b(mobile money|momo|m-?pesa|airtel money|orange money|western union|moneygram|bitcoin|btc|crypto\w*|usdt|gift ?cards?|cartes? cadeaux?)\b/;
const YOU_PAY = /\b(pay|send|deposit|transfer|payer|verser|envoyer)\b/;
const PAID_TO_YOU = /\b(salary|salaire|stipend|allowance|per diem|wage|remuneration|you will (be paid|receive)|paid to you|we pay|payment of (your|the) (salary|fee))\b/;

// "Send your CV on WhatsApp", not a product that works "across chat, email and WhatsApp".
const CHAT_ONLY =
  /\b(apply|contact|send|reach|message|text|dm|inbox|write|call|postul\w+|contact\w+|ecri\w+|envoy\w+)\b.{0,50}\b(on|via|through|by|at|over|using|to|sur|par|a)\s+(our\s+|my\s+|the\s+|notre\s+)?(whatsapp|telegram)\b|\b(whatsapp|telegram)\b.{0,30}(only|uniquement|seulement|\+?\d[\d\s-]{7,})/;
const ID_COPY = /\b(copy|scan|photo|picture|copie|photocopie)\b.{0,30}\b(of )?(your |de votre |d'une |de la )?(national id|id card|identity card|passport|passeport|carte d'identite|piece d'identite)\b/;
const EASY_MONEY =
  /\b(earn|make|gagne[rz]?)\b.{0,20}[$€£]?\s?\d[\d,.]*\s?(usd|eur|rwf|kes|ugx|\$|€|£)?.{0,12}\b(per|a|each|every|par)\s?(day|hour|week|jour|heure|semaine)\b.{0,80}\b(from home|your phone|no experience|easy|simple|a domicile|sans experience)\b|\b(easy|quick|fast) money\b|\bunlimited (earnings?|income)\b|\bget paid (daily|instantly)\b|\bargent facile\b/;
const NO_INTERVIEW = /\b(no|without|sans)\s+(an? )?(interview|entretien)\b|\b(instant|same[- ]day) (hire|hiring|job offer|employment)\b|\bhired (immediately|on the spot)\b/;
const GUARANTEED = /\b(guaranteed?|garanti\w*|100%)\s+(job|visa|placement|employment|income|salary|emploi|travail)\b|\b(job|visa|placement|emploi)\s+(is\s+)?(guaranteed|garanti\w*)\b/;
const ABROAD_OFFER = /\b(free visa|direct visa|visa (and|&|\+) (air )?tickets?\s+(are\s+|is\s+)?(free|provided|included)|free (air )?ticket|visa gratuit)\b/;
const PRESSURE = /\b(limited|few|only \d+)\s+(slots?|spaces?|places?|positions? (left|remaining))\b|\b(hurry|act (now|fast)|apply (now|today) before)\b|\bplaces? limitees?\b/;
const NO_EMPLOYER = /^(confidential|confidentiel\w*|undisclosed|anonymous|anonyme|private|n\/?a|none|unknown|company|employer|hiring|recruiter|recruitment)$/;

const SHORTENER = /(^|\.)(bit\.ly|tinyurl\.com|t\.co|goo\.gl|rebrand\.ly|cutt\.ly|is\.gd|shorturl\.at|ow\.ly|rb\.gy|tiny\.cc|linktr\.ee|lnkd\.in)$/;
const FORM = /(^|\.)(forms\.gle|typeform\.com|jotform\.com|surveymonkey\.com|forms\.office\.com)$|^docs\.google\.com$/;
/** Applicant systems employers pay for: an application there goes to the employer. */
const APPLICANT_SYSTEMS: readonly [RegExp, string][] = [
  [/(^|\.)greenhouse\.io$/, "Greenhouse"],
  [/(^|\.)lever\.co$/, "Lever"],
  [/(^|\.)ashbyhq\.com$/, "Ashby"],
  [/(^|\.)workable\.com$/, "Workable"],
  [/(^|\.)smartrecruiters\.com$/, "SmartRecruiters"],
  [/(^|\.)myworkdayjobs\.com$/, "Workday"],
  [/(^|\.)bamboohr\.com$/, "BambooHR"],
  [/(^|\.)teamtailor\.com$/, "Teamtailor"],
  [/(^|\.)recruitee\.com$/, "Recruitee"],
  [/(^|\.)personio\.(de|com)$/, "Personio"],
  [/(^|\.)icims\.com$/, "iCIMS"],
  [/(^|\.)jobvite\.com$/, "Jobvite"],
];
/** Sources that check who posts, or charge employers to post. */
const CHECKED_SOURCES: Record<string, string> = {
  RELIEFWEB: "Listed on ReliefWeb, which checks the organisations that post there",
  WEWORKREMOTELY: "Listed on We Work Remotely, where employers pay to post",
};

const LINK = /https?:\/\/[^\s)<>"']*[^\s)<>"'.,;:!?]/gi;

/**
 * The first sentence a cue matches, unless that sentence denies it. `plain`
 * cues have a "no" of their own ("no interview", "no experience needed"), so a
 * denial isn't looked for.
 */
function sentenceWith(lines: readonly string[], cue: RegExp, { unless, plain = false }: { unless?: (line: string) => boolean; plain?: boolean } = {}): string | null {
  for (const line of lines) {
    const text = flat(line);
    if (cue.test(text) && (plain || !DENIES.test(text)) && !unless?.(text)) return shorten(line);
  }
  return null;
}

/** What to look at before applying for a posting. */
export function checkPosting(input: SafetyInput): SafetyCheck {
  const body = /<[a-z][\s\S]*>/i.test(input.description) ? htmlToText(input.description) : input.description;
  const lines = sentences(`${input.title}\n${body}`);
  const flags: SafetyFlag[] = [];
  const add = (level: SafetyLevel, code: string, text: string, quote?: string | null) => {
    if (!flags.some((flag) => flag.code === code)) flags.push({ code, level, text, ...(quote ? { quote } : {}) });
  };

  // ─── Danger ───────────────────────────────────────────────────────────────
  const fee = sentenceWith(lines, ASKS_FEE, { unless: (text) => EMPLOYER_PAYS.test(text) });
  if (fee) add("danger", "asks-fee", "Asks you to pay. A real employer never charges you to apply, train or get the job", fee);

  const secrets = sentenceWith(lines, ASKS_SECRETS, { unless: (text) => !ASKS_FOR.test(text) });
  if (secrets) add("danger", "asks-secrets", "Asks for bank or card details, or a code sent to your phone. Never share these to apply", secrets);

  const method = sentenceWith(lines, PAY_METHOD, { unless: (text) => !YOU_PAY.test(text) || PAID_TO_YOU.test(text) || EMPLOYER_PAYS.test(text) });
  if (method) add("danger", "pay-method", "Asks you to send money in a way that can't be taken back", method);

  // ─── Caution ──────────────────────────────────────────────────────────────
  const chat = sentenceWith(lines, CHAT_ONLY);
  if (chat) add("caution", "chat-only", "Asks you to apply over WhatsApp or Telegram, not by email or on a site", chat);

  const company = flat(input.company).replace(/[^\p{L}\p{N}/ ]+/gu, " ").trim();
  if (!input.unnamed && (!company || NO_EMPLOYER.test(company))) add("caution", "no-employer", "Doesn't say who the employer is");

  const emails = findEmails(body);
  const freeMail = emails.find((email) => FREEMAIL.has(email.split("@")[1] ?? ""));
  if (freeMail && company && !NO_EMPLOYER.test(company)) {
    add("caution", "free-mail", `The address to write to is a free one (${freeMail.split("@")[1]}), not the employer's own. Small organisations do this too, so check who it is`);
  }

  const links = [input.url, ...(body.match(LINK) ?? [])].map(domainOf).filter(Boolean);
  const short = links.find((domain) => SHORTENER.test(domain));
  if (short) add("caution", "short-link", `Uses a shortened link (${short}), which hides where it leads`);
  const form = links.find((domain) => FORM.test(domain));
  if (form) add("caution", "form-link", "Takes applications through an online form anyone can make, not the employer's own site");

  const idCopy = sentenceWith(lines, ID_COPY);
  if (idCopy) add("caution", "id-copy", "Asks for a copy of your ID or passport with the application. Only send it once you've checked who the employer is", idCopy);

  const easy = sentenceWith(lines, EASY_MONEY, { plain: true });
  if (easy) add("caution", "easy-money", "Promises high pay for little work", easy);
  const noInterview = sentenceWith(lines, NO_INTERVIEW, { plain: true });
  if (noInterview) add("caution", "no-interview", "Offers the job without an interview", noInterview);
  const guaranteed = sentenceWith(lines, GUARANTEED);
  if (guaranteed) add("caution", "guaranteed", "Guarantees a job, a visa or an income. Nobody honest can", guaranteed);
  const abroad = sentenceWith(lines, ABROAD_OFFER);
  if (abroad) add("caution", "abroad-offer", "Promises a free visa or ticket for work abroad. Offers like this often lead to fees later", abroad);
  const pressure = sentenceWith(lines, PRESSURE);
  if (pressure) add("caution", "pressure", "Pushes you to hurry", pressure);

  if (input.complete !== false && body.replace(/\s+/g, " ").trim().length < THIN_LENGTH) {
    add("caution", "thin", "Says very little about the job");
  }

  // ─── In its favour ────────────────────────────────────────────────────────
  const checked = input.source ? CHECKED_SOURCES[input.source] : undefined;
  if (checked) add("good", "checked-source", checked);
  const site = domainOf(input.url);
  const system = APPLICANT_SYSTEMS.find(([pattern]) => pattern.test(site));
  if (system) add("good", "applicant-system", `Applications go through ${system[1]}, a system employers pay for`);
  else if (site && !isBoardLink(input.url) && !SHORTENER.test(site) && !FORM.test(site) && emails.some((email) => (email.split("@")[1] ?? "").endsWith(site.split(".").slice(-2).join(".")))) {
    add("good", "own-domain", "The address to write to is on the same site as the posting");
  }

  const dangers = flags.filter((flag) => flag.level === "danger").length;
  const cautions = flags.filter((flag) => flag.level === "caution").length;
  const order: Record<SafetyLevel, number> = { danger: 0, caution: 1, good: 2 };
  return {
    verdict: dangers > 0 ? "scam" : cautions >= 2 ? "check" : "clear",
    flags: [...flags].sort((a, b) => order[a.level] - order[b.level]),
  };
}

/** What to do about a verdict, in a sentence. */
export const SAFETY_ADVICE: Record<SafetyVerdict, string> = {
  scam: "Don't pay anything, and don't send documents or codes. A real employer never asks for money to hire you.",
  check: "Look the employer up before you send anything personal.",
  clear: "hunt read the posting's wording and links. It can't tell you the employer is real.",
};

/** The flags as the lists of reasons show them: a good sign with ✓, the rest with –. */
export const safetyReasons = (check: SafetyCheck): { text: string; good: boolean }[] => check.flags.map((flag) => ({ text: flag.text, good: flag.level === "good" }));
