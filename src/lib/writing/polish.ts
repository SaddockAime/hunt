import { stylePack } from "./packs";

// hunt: the last, safe tidy-up of what an AI wrote, before it's saved. Only
// typography: dashes, spaces, stray Markdown, and the quotes and spacing of the
// document's language (hidden characters already went: ../without-hidden.ts). It never changes a word: what reads as stock is
// for the user to see and decide (./check-style.ts).

export type PolishKind = "resume" | "letter" | "email";

const NBSP = "\u00a0";

/**
 * The text with an em-dash turned into a comma (between numbers, an en-dash,
 * as in "2019–2021"), doubled spaces made single, **bold** and *italic*
 * marks taken off, and, in French, a non-breaking space before ; : ! ? and
 * « » quotes. A spaced en-dash between words reads as an em-dash in a letter
 * or an email, and is a comma there too; a resume keeps it.
 */
export function polish(text: string, language: string | null | undefined, kind: PolishKind = "letter"): string {
  if (!text) return text;
  const pack = stylePack(language);
  let out = text
    .replace(/\r\n?/g, "\n")
    // A non-breaking hyphen, which nobody types.
    .replace(/\u2011/g, "-")
    // A dash that starts a line, as a list mark, goes.
    .replace(/^[ \t]*—[ \t]*/gm, "")
    .replace(/(\d)\s*—\s*(\d)/g, "$1–$2")
    .replace(/[ \t]*—[ \t]*/g, ", ")
    .replace(/\*\*([^*\n]+?)\*\*/g, "$1")
    .replace(/(?<![\p{L}\p{N}*])\*([^*\s](?:[^*\n]*[^*\s])?)\*(?![\p{L}\p{N}*])/gu, "$1")
    .replace(/(?<![\p{L}\p{N}_])__([^_\n]+?)__(?![\p{L}\p{N}_])/gu, "$1");
  if (kind !== "resume") out = out.replace(/(\p{L})[ \t]+–[ \t]+(\p{L})/gu, "$1, $2");
  // Unusual spaces become plain ones, except inside a number ("12 000") and in French, which uses them.
  if (!pack.frenchTypography) out = out.replace(/(?<!\d)[\u00a0\u2000-\u200a\u202f\u205f]|[\u00a0\u2000-\u200a\u202f\u205f](?!\d)/g, " ");
  out = out
    .replace(/[ \t]{2,}/g, " ")
    .replace(/[ \t]+([,.])/g, "$1")
    .replace(/,[ \t]*,/g, ",")
    // ", ." from a dash at a sentence's end.
    .replace(/,([.!?])/g, "$1");
  if (pack.frenchTypography) {
    out = out
      .replace(/["“]([^"”\n]+)["”]/g, `«${NBSP}$1${NBSP}»`)
      .replace(/«[ \t\u00a0\u202f]*/g, `«${NBSP}`)
      .replace(/[ \t\u00a0\u202f]*»/g, `${NBSP}»`)
      // Not in a link ("https://") or a time ("10:30"): only where a space or the end follows.
      .replace(/(\S)[ \t\u00a0\u202f]?([;:!?])(?=[\s)»]|$)/g, `$1${NBSP}$2`);
  }
  return out
    .split("\n")
    .map((line) => line.trimEnd())
    .join("\n")
    .trim();
}
