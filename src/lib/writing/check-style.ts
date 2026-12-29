import { stylePack } from "./packs";
import type { PolishKind } from "./polish";

// hunt: "Reads as generic". Signs that a piece of a letter, an email or a
// resume reads as stock or machine-written: the phrases its language's pack
// lists, a sentence that runs on, several sentences that start the same way,
// one that's all about "I", every sentence the same length, an em-dash, an
// exclamation mark in a letter. Pure, with no AI and no request, so it runs
// as the page is drawn and works the same without an AI provider. It only
// points; the user decides.

export type StyleFlag = {
  code: "phrase" | "long-sentence" | "same-start" | "first-person" | "same-rhythm" | "not-only" | "dash" | "exclamation";
  /** What it's about, as it's written there: "passionate about". */
  words: string;
  /** The whole note, for the user: "“passionate about” reads as stock wording. Show it with something you did." */
  text: string;
};

/** A sentence longer than this many words is hard to read. */
const LONG_SENTENCE = 40;
/** No more notes than this for one part: the first few are what matter. */
const MAX_FLAGS = 5;

const sentencesOf = (text: string) =>
  text
    .split(/\n+/)
    .flatMap((line) => line.split(/(?<=[.!?])\s+(?=\P{Ll})/u))
    .map((sentence) => sentence.trim())
    .filter((sentence) => /\p{L}/u.test(sentence));

const wordsOf = (sentence: string) => sentence.split(/\s+/).filter((word) => /[\p{L}\p{N}]/u.test(word));

/** A sentence's first word, lower case, without what's around it: "I'm" → "i", "J'ai" → "j". */
const firstWord = (sentence: string) => (/^[^\p{L}]*(\p{L}+)/u.exec(sentence)?.[1] ?? "").toLowerCase();

/**
 * What reads as generic in one part of a document. A resume's bullets are
 * checked for phrases and dashes only: they're meant to be short and to start
 * alike, with a verb.
 */
export function checkStyle(text: string, language: string | null | undefined, kind: PolishKind = "letter"): StyleFlag[] {
  const flags: StyleFlag[] = [];
  const pack = stylePack(language);
  const prose = kind !== "resume";

  const seen = new Set<string>();
  for (const entry of pack.avoid) {
    const found = entry.pattern.exec(text);
    if (!found || seen.has(entry.words)) continue;
    seen.add(entry.words);
    flags.push({ code: "phrase", words: found[0], text: `“${found[0]}” reads as stock wording. ${entry.instead}` });
  }

  if (/—/.test(text)) flags.push({ code: "dash", words: "—", text: "An em-dash (—) is a common sign of AI writing. Use a comma, a colon or a full stop." });
  if (pack.notOnly) {
    const found = pack.notOnly.exec(text);
    if (found) flags.push({ code: "not-only", words: found[0], text: "“Not only… but also” and “not just… but” are patterns AI writing leans on. Say the two things plainly." });
  }

  if (prose) {
    if (text.includes("!")) flags.push({ code: "exclamation", words: "!", text: "An exclamation mark reads as overexcited in an application. A full stop does it." });

    const sentences = sentencesOf(text);
    const lengths = sentences.map((sentence) => wordsOf(sentence).length);
    const longest = Math.max(0, ...lengths);
    if (longest > LONG_SENTENCE) {
      const sentence = sentences[lengths.indexOf(longest)];
      flags.push({ code: "long-sentence", words: `${wordsOf(sentence).slice(0, 6).join(" ")}…`, text: `A sentence of ${longest} words is hard to follow. Split it in two.` });
    }

    if (sentences.length >= 4) {
      const starts = sentences.map(firstWord);
      const mine = starts.filter((word) => pack.firstPerson.includes(word)).length;
      if (pack.firstPerson.length > 0 && mine / starts.length > 0.5) {
        const pronoun = sentences.find((sentence) => pack.firstPerson.includes(firstWord(sentence)))?.match(/^[^\p{L}]*(\p{L}+)/u)?.[1] ?? "I";
        flags.push({ code: "first-person", words: pronoun, text: `${mine} of ${starts.length} sentences start with “${pronoun}”. Start some with the work, the company or the result.` });
      } else {
        const counts = new Map<string, number>();
        for (const word of starts) if (word && !pack.firstPerson.includes(word)) counts.set(word, (counts.get(word) ?? 0) + 1);
        const [word, count] = [...counts].sort((a, b) => b[1] - a[1])[0] ?? ["", 0];
        if (count >= 3) {
          const shown = sentences.find((sentence) => firstWord(sentence) === word)?.match(/^[^\p{L}]*(\p{L}+)/u)?.[1] ?? word;
          flags.push({ code: "same-start", words: shown, text: `${count} sentences start with “${shown}”. Vary how they begin.` });
        }
      }
    }

    // Five or more sentences, every one within a few words of the others: the even beat of machine text.
    if (lengths.length >= 5) {
      const mean = lengths.reduce((sum, length) => sum + length, 0) / lengths.length;
      if (lengths.every((length) => Math.abs(length - mean) <= 3)) {
        flags.push({ code: "same-rhythm", words: "", text: "Every sentence is about the same length, which reads as mechanical. Make one short, or join two." });
      }
    }
  }
  return flags.slice(0, MAX_FLAGS);
}
