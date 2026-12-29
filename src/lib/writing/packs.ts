import { Tone } from "@/generated/prisma/enums";
import { knownLanguage } from "@/lib/document-language";

// hunt: how letters and messages are written in each language, so what hunt
// writes reads like a capable person wrote it, in the way that language's
// letters usually go: the closing line for each tone, the conventions a
// reader expects, and the stock or machine-sounding phrases to leave out,
// each with a plainer way to say it. The AI's prompts carry them
// (writingStyle in src/lib/ai/tasks/prompt-parts.ts), the sign-off comes
// from them, and checkStyle (./check-style.ts) flags the phrases in what's
// written, with or without AI.
//
// English and French are complete. German, Dutch, Spanish, Italian and
// Portuguese have their usual closings. Swahili and Kinyarwanda carry
// conventions only, no fixed phrases: those wait for a native speaker's
// review, so hunt doesn't put words in a letter it can't vouch for. Any
// other language gets the general rules alone.

/** A phrase that reads as stock or machine-written, and what to do instead. */
type AvoidPhrase = {
  /** Matched case-insensitively, as whole words. */
  pattern: RegExp;
  /** How the prompt names it: "passionate about". */
  words: string;
  /** A plainer way, in English (the app's language): "Show it with something you did." */
  instead: string;
};

export type StylePack = {
  tag: string;
  /** The closing line before the name, for each tone, with its own punctuation; null to keep the one the AI wrote. */
  signOffs: Record<Tone, string> | null;
  /** What a reader of a letter in this language expects, for the prompt (in English). */
  conventions: string[];
  avoid: AvoidPhrase[];
  /** The pronoun "I" as a sentence starts with it, lower case, to notice a letter that's all about the writer. */
  firstPerson: string[];
  /** "not only … but also", the construction that gives machine text away, in this language. */
  notOnly?: RegExp;
  /** French typography: a non-breaking space before ; : ! ? and « » quotes. */
  frenchTypography?: boolean;
  /** The words a template fills its blanks with when the profile or job has nothing. */
  words: { and: string; yourCompany: string; advertised: string; recently: string };
};

/** A whole-word, case-insensitive pattern from a phrase's regex source. */
const phrase = (source: string) => new RegExp(`(?<![\\p{L}\\p{N}])(?:${source})(?![\\p{L}\\p{N}])`, "iu");
const avoid = (source: string, words: string, instead: string): AvoidPhrase => ({ pattern: phrase(source), words, instead });

const ENGLISH: StylePack = {
  tag: "en",
  signOffs: { [Tone.WARM]: "Warm regards,", [Tone.DIRECT]: "Best,", [Tone.FORMAL]: "Kind regards," },
  conventions: [
    "Address a named person as \"Dear Ms Surname,\" or \"Dear Mr Surname,\" only when the posting names them; otherwise \"Dear <Company> team,\".",
    "Keep British or American spelling as the posting uses it, and the same throughout.",
    "Contractions (I'm, I've, I'd) are natural in a warm or direct letter; leave them out of a formal one.",
  ],
  avoid: [
    avoid("I(?: am|['’]m) (?:so |very |truly )?(?:thrilled|excited|delighted|eager) to", "I am thrilled/excited to", "Say what draws you to the job instead."),
    avoid("I(?: am|['’]m) writing to (?:apply|express)", "I am writing to apply", "Start with why this job, or simply \"I'm applying for…\"."),
    avoid("passionate about", "passionate about", "Show it with something you did."),
    avoid("delv(?:e|es|ed|ing)", "delve", "Use \"look at\" or \"work on\"."),
    avoid("leverag(?:e|es|ed|ing)", "leverage", "Use \"use\"."),
    avoid("utili[sz](?:e|es|ed|ing)", "utilize", "Use \"use\"."),
    avoid("in today['’]?s (?:fast-paced|ever-changing|rapidly changing|dynamic|competitive|digital)(?: \\w+)?", "in today's fast-paced world", "Leave it out."),
    avoid("fast-paced environment", "fast-paced environment", "Say what the pace was, or leave it out."),
    avoid("ever-(?:evolving|changing) landscape|the (?:\\w+ )?landscape of", "the evolving landscape", "Leave it out."),
    avoid("I(?: am|['’]m) confident (?:that|in my ability)", "I am confident that", "Leave it out and let the example make the case."),
    avoid("(?:align|aligns|aligned) (?:perfectly |closely |well )?with", "aligns with", "Use \"fits\" or \"matches\"."),
    avoid("showcas(?:e|es|ed|ing)", "showcase", "Use \"show\"."),
    avoid("a testament to", "a testament to", "Use \"shows\"."),
    avoid("spearhead(?:s|ed|ing)?", "spearheaded", "Use \"led\" or \"started\"."),
    avoid("synerg(?:y|ies|istic)", "synergy", "Say what worked together."),
    avoid("seamless(?:ly)?", "seamless", "Say what became easier."),
    avoid("cutting-edge|state-of-the-art", "cutting-edge", "Name the technology."),
    avoid("results-driven|detail-oriented|self-starter|go-getter|team player", "results-driven, team player", "Show it with an example."),
    avoid("(?:unique|diverse|valuable) (?:skill ?set|blend of skills|perspective)", "unique skill set", "Name the skill."),
    avoid("hit the ground running", "hit the ground running", "Say what you'd do first."),
    avoid("(?:a |the )?perfect fit|an? (?:ideal|great|excellent) fit", "a perfect fit", "Let the example show the fit."),
    avoid("foster(?:s|ed|ing)?", "foster", "Use \"build\" or \"encourage\"."),
    avoid("embark(?:ed|ing)? on", "embark on", "Use \"start\"."),
    avoid("navigat(?:e|ed|ing) (?:the )?complex(?:ities)?", "navigate complexities", "Say what was hard and what you did."),
    avoid("(?:meticulous|meticulously)", "meticulous", "Show the care with a detail."),
    avoid("(?:invaluable|unparalleled|unwavering)", "invaluable, unwavering", "Use a plainer word, or show it."),
    avoid("(?:moreover|furthermore|additionally),", "Moreover, / Furthermore,", "Start with what's new, or use \"Also\"."),
    avoid("resonat(?:e|es|ed|ing) with", "resonates with", "Say what you liked, and why."),
    avoid("proven track record", "proven track record", "Give one result instead."),
    avoid("honed", "honed", "Use \"learned\" or \"practised\"."),
    avoid("adept at|well[- ]versed in", "adept at, well-versed in", "Say what you've done with it."),
    avoid("wealth of (?:experience|knowledge)", "a wealth of experience", "Say how many years, and where."),
    avoid("(?:excited|thrilled|eager) (?:about|by|for) (?:the|this) (?:opportunity|prospect)", "excited about this opportunity", "Say what draws you to the job instead."),
    avoid("look(?:ing)? forward to the opportunity", "I look forward to the opportunity", "Say you'd be glad to talk."),
    avoid("pivotal", "pivotal", "Use \"key\", or say what depended on it."),
    avoid("underscor(?:e|es|ed|ing)", "underscores", "Use \"shows\"."),
    avoid("tapestry|in the realm of", "tapestry, in the realm of", "Say the thing itself."),
    avoid("orchestrat(?:e|es|ed|ing)", "orchestrated", "Use \"ran\" or \"organised\"."),
    avoid("commitment to excellence", "commitment to excellence", "Show the standard with an example."),
    avoid("(?:meaningful|lasting) (?:impact|difference)|impactful", "a meaningful impact", "Say what changed."),
    avoid("dynamic (?:team|environment|company|organi[sz]ation)", "dynamic team", "Leave out \"dynamic\"."),
  ],
  firstPerson: ["i"],
  notOnly: /\bnot (?:only\b[^.!?]*\bbut also|just\b[^.!?]{0,80}\bbut)\b/i,
  words: { and: "and", yourCompany: "your company", advertised: "advertised", recently: "recently" },
};

const FRENCH: StylePack = {
  tag: "fr",
  signOffs: {
    [Tone.WARM]: "Bien cordialement,",
    [Tone.DIRECT]: "Cordialement,",
    [Tone.FORMAL]: "Veuillez agréer l'expression de mes salutations distinguées.",
  },
  conventions: [
    "Vouvoyez le lecteur d'un bout à l'autre (write to the reader as \"vous\" throughout).",
    "A French cover letter usually goes: what the candidate knows of the company and its need (vous), what the candidate brings, with an example (moi), then how they'd work together (nous), and a short closing that asks for an interview.",
    "Keep sentences shorter than formal French often allows, and avoid chains of nouns (\"la mise en œuvre de l'optimisation de…\").",
    "When the profile doesn't make the candidate's gender clear, phrase sentences so that no adjective or participle has to agree with them (not \"motivé(e)\").",
    "Use a non-breaking space before : ; ! ? and French quotes « ».",
  ],
  avoid: [
    avoid("je me permets de", "Je me permets de", "Go straight to the point: \"Je postule…\"."),
    avoid("dynamique,? (?:et )?motivée?s?|motivée?s? et dynamiques?", "dynamique et motivé", "Show it with an example."),
    avoid("passionnée?s? (?:par|de)", "passionné par", "Show it with something you did."),
    avoid("force de propositions?", "force de proposition", "Give one idea you carried through."),
    avoid("(?:excellent |bon |grand )?sens (?:du relationnel|de l'organisation|des responsabilités)|esprit d'équipe", "sens du relationnel, esprit d'équipe", "Show it with an example."),
    avoid("dans un (?:monde|contexte|environnement) en (?:constante|perpétuelle) évolution", "dans un monde en constante évolution", "Leave it out."),
    avoid("en (?:parfaite )?adéquation avec", "en adéquation avec", "Use \"correspond à\"."),
    avoid("(?:une )?(?:véritable|réelle) valeur ajoutée", "une véritable valeur ajoutée", "Say what you'd bring, concretely."),
    avoid("je suis (?:convaincue?|persuadée?|certaine?) que", "je suis convaincu que", "Leave it out and let the example convince."),
    avoid("mettre à profit", "mettre à profit", "Use \"utiliser\" or \"apporter\"."),
    avoid("(?:solide|riche) expérience", "solide expérience", "Say how many years, and where."),
    avoid("n'hésitez pas à", "n'hésitez pas à", "Offer a conversation instead: \"Je serais ravi d'en parler…\" or \"Je me tiens à votre disposition…\"."),
  ],
  firstPerson: ["je", "j"],
  notOnly: /\bnon seulement\b[^.!?]*\bmais (?:aussi|également)\b/i,
  frenchTypography: true,
  words: { and: "et", yourCompany: "votre entreprise", advertised: "proposé", recently: "récemment" },
};

const GERMAN: StylePack = {
  tag: "de",
  // No comma after the closing in German.
  signOffs: { [Tone.WARM]: "Mit freundlichen Grüßen", [Tone.DIRECT]: "Freundliche Grüße", [Tone.FORMAL]: "Mit freundlichen Grüßen" },
  conventions: [
    "Siezen throughout (write to the reader as \"Sie\").",
    "Don't open with \"Hiermit bewerbe ich mich\": start with what draws the candidate to the job.",
    "\"Mit freundlichen Grüßen\" takes no comma.",
  ],
  avoid: [avoid("hiermit bewerbe ich mich", "Hiermit bewerbe ich mich", "Start with what draws you to the job.")],
  firstPerson: ["ich"],
  words: { and: "und", yourCompany: "Ihr Unternehmen", advertised: "ausgeschriebene", recently: "kürzlich" },
};

const DUTCH: StylePack = {
  tag: "nl",
  signOffs: { [Tone.WARM]: "Met vriendelijke groet,", [Tone.DIRECT]: "Met vriendelijke groet,", [Tone.FORMAL]: "Met vriendelijke groet," },
  conventions: ["Write to the reader as \"u\", unless the posting itself uses \"je\"; then \"je\" throughout."],
  avoid: [avoid("graag wil ik (?:hierbij )?solliciteren", "Graag wil ik solliciteren", "Start with what draws you to the job.")],
  firstPerson: ["ik"],
  words: { and: "en", yourCompany: "uw organisatie", advertised: "geadverteerde", recently: "onlangs" },
};

const SPANISH: StylePack = {
  tag: "es",
  signOffs: { [Tone.WARM]: "Un cordial saludo,", [Tone.DIRECT]: "Saludos cordiales,", [Tone.FORMAL]: "Atentamente," },
  conventions: ["Write to the reader as \"usted\", unless the posting itself uses \"tú\"."],
  avoid: [],
  firstPerson: ["yo"],
  words: { and: "y", yourCompany: "su empresa", advertised: "ofertado", recently: "recientemente" },
};

const ITALIAN: StylePack = {
  tag: "it",
  signOffs: { [Tone.WARM]: "Cordiali saluti,", [Tone.DIRECT]: "Cordiali saluti,", [Tone.FORMAL]: "Distinti saluti," },
  conventions: ["Write to the reader with the formal \"Lei\"."],
  avoid: [],
  firstPerson: ["io"],
  words: { and: "e", yourCompany: "la vostra azienda", advertised: "proposto", recently: "di recente" },
};

const PORTUGUESE: StylePack = {
  tag: "pt",
  signOffs: { [Tone.WARM]: "Cordialmente,", [Tone.DIRECT]: "Atenciosamente,", [Tone.FORMAL]: "Atenciosamente," },
  conventions: ["Write to the reader formally (\"o senhor\", \"a senhora\", or impersonally), as Brazilian business letters do unless the posting is from Portugal."],
  avoid: [],
  firstPerson: ["eu"],
  words: { and: "e", yourCompany: "sua empresa", advertised: "anunciado", recently: "recentemente" },
};

// Conventions only, until a native speaker has reviewed fixed phrases for them.
const SWAHILI: StylePack = {
  tag: "sw",
  signOffs: null,
  conventions: [
    "Write the Swahili of East African offices, not a word-for-word translation of an English letter.",
    "Use the formal, respectful register of a job application, and the business words people in Kenyan and Tanzanian offices use; keep an English technical term where that is what people say, rather than coining one.",
    "Close with a formal Swahili closing usual in application letters.",
  ],
  avoid: [],
  firstPerson: ["mimi"],
  words: { and: "na", yourCompany: "kampuni yenu", advertised: "iliyotangazwa", recently: "hivi karibuni" },
};

const KINYARWANDA: StylePack = {
  tag: "rw",
  signOffs: null,
  conventions: [
    "Write the Kinyarwanda of formal Rwandan letters, addressing the reader respectfully (\"Nyakubahwa\") and in the respectful plural.",
    "Keep an English or French technical term where that is what Rwandan offices use, rather than coining a Kinyarwanda one, and don't translate English idioms word for word.",
    "Close with the formal thanks usual at the end of a Rwandan application letter.",
  ],
  avoid: [],
  firstPerson: [],
  words: { and: "na", yourCompany: "ikigo cyanyu", advertised: "wamamajwe", recently: "vuba aha" },
};

/** The general rules alone, for a language without a pack. */
const GENERAL: StylePack = { tag: "", signOffs: null, conventions: [], avoid: [], firstPerson: [], words: ENGLISH.words };

const PACKS: Record<string, StylePack> = Object.fromEntries([ENGLISH, FRENCH, GERMAN, DUTCH, SPANISH, ITALIAN, PORTUGUESE, SWAHILI, KINYARWANDA].map((pack) => [pack.tag, pack]));

/** The pack for a language, by its name ("French") or tag ("fr"); the general one for any other. Without a language, English's. */
export function stylePack(language: string | null | undefined): StylePack {
  const name = language?.trim();
  if (!name) return ENGLISH;
  const tag = knownLanguage(name)?.tag ?? name.toLowerCase();
  return PACKS[tag] ?? GENERAL;
}

/** The sign-off a letter in this language and tone takes, or null when the AI's own is kept. */
export function packSignOff(language: string | null | undefined, tone: Tone): string | null {
  return stylePack(language).signOffs?.[tone] ?? null;
}

/** The sign-off to use: the language's own, else the one written, else the English one for the tone. */
export function signOffFor(language: string | null | undefined, tone: Tone, written = ""): string {
  return packSignOff(language, tone) ?? (written.trim() || ENGLISH.signOffs![tone]);
}

/** Every closing hunt knows, to take one the AI put into a paragraph out again. */
export const KNOWN_SIGN_OFFS: readonly string[] = [
  ...new Set([
    ...Object.values(PACKS).flatMap((pack) => (pack.signOffs ? Object.values(pack.signOffs) : [])),
    "Best regards,",
    "Sincerely,",
    "Yours sincerely,",
    "Yours faithfully,",
    "Regards,",
    "Cordialement,",
    "Bien à vous,",
    "Viele Grüße",
    "Saludos,",
  ]),
];
