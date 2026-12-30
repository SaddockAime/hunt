// The dates resumes give, in English and French (hunt): "Sept/2025 - Currently",
// "09/2021 to 2023", "Since 2022", "janvier 2020 – aujourd'hui". Pure.

export type Span = { startYear: number | null; startMonth: number | null; endYear: number | null; endMonth: number | null; current: boolean };
export const NO_SPAN: Span = { startYear: null, startMonth: null, endYear: null, endMonth: null, current: false };

/** The first letters of each month, in English and French, without accents. */
const MONTHS: readonly [RegExp, number][] = [
  [/^jan/, 1],
  [/^(?:feb|fev)/, 2],
  [/^mar/, 3],
  [/^(?:apr|avr)/, 4],
  [/^(?:may|mai)/, 5],
  [/^(?:jun|juin)/, 6],
  [/^(?:jul|juil)/, 7],
  [/^(?:aug|aou)/, 8],
  [/^sep/, 9],
  [/^oct/, 10],
  [/^nov/, 11],
  [/^dec/, 12],
];

const MONTH =
  "(?:jan(?:uary|vier)?|feb(?:ruary)?|f[ée]v(?:rier)?|mar(?:ch|s)?|apr(?:il)?|avr(?:il)?|may|mai|june?|juin|july?|juil(?:let)?|aug(?:ust)?|ao[uû]t|sep(?:t(?:ember|embre)?)?|oct(?:ober|obre)?|nov(?:ember|embre)?|dec(?:ember)?|d[ée]c(?:embre)?)(?![\\p{L}])\\.?";
/** A year of a working life, never part of a longer number such as a phone's. */
const YEAR = "(?<!\\d)(?:19|20)\\d{2}(?!\\d)";
/** "Sept 2025", "Sept/2025", "09/2025", "2025-09", "2025". */
const POINT = `(?:(?:\\d{1,2}(?:st|nd|rd|th)?\\s+)?${MONTH}\\s*[/,'’-]?\\s*${YEAR}|(?<!\\d)\\d{1,2}[/.]\\d{1,2}[/.]${YEAR}|(?<!\\d)\\d{1,2}[/.-]${YEAR}|${YEAR}[-/.]\\d{1,2}(?!\\d)|${YEAR})`;
const NOW = "(?:present|currently|current|now|today|ongoing|till (?:date|now)|to date|date|pr[ée]sent|aujourd['’]hui|en cours|actuel(?:lement)?|[àa] ce jour|ce jour|[àa] pr[ée]sent|maintenant|(?:[àa] )?nos jours)";
const TO = "\\s*(?:[-–—]+|\\bup (?:to|till|until)\\b|\\bto\\b|\\buntil\\b|\\btill\\b|\\bjusqu['’](?:[àa]u?)?|(?<!\\p{L})[àa](?!\\p{L})|\\bau\\b)\\s*";
const RANGE = new RegExp(`(?:\\b(?:from|de)\\s+)?(${POINT})${TO}(${POINT}|${NOW})`, "iu");
const SINCE = new RegExp(`\\b(?:since|depuis)\\s+(${POINT})`, "iu");
const SINGLE = new RegExp(`(${POINT})`, "iu");

/** A point in time: its year, and its month when it says one. */
function point(text: string): { year: number; month: number | null } {
  const value = text.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
  const year = Number(/(?:19|20)\d{2}/.exec(value)![0]);
  const word = /[a-z]{3,}/.exec(value)?.[0];
  if (word) return { year, month: MONTHS.find(([pattern]) => pattern.test(word))?.[1] ?? null };
  const numbers = value.match(/\d+/g)!.map(Number);
  // Day.month.year, month.year or year.month.
  const month = numbers.length === 3 ? numbers[1] : numbers.length === 2 ? (numbers[0] === year ? numbers[1] : numbers[0]) : null;
  return { year, month: month !== null && month >= 1 && month <= 12 ? month : null };
}

/** A line without stray separators, brackets left empty or doubled spaces. */
export const tidy = (text: string) =>
  text
    .replace(/\(\s*[-–—,]*\s*\)|\[\s*\]/g, " ")
    .replace(/\|(?:\s*\|)+/g, "|")
    .replace(/\s+/g, " ")
    .replace(/^[\s,;|•·:–—-]+|[\s,;|•·:–—-]+$/g, "")
    .trim();

/** The dates a line gives, and the line without them; null when it gives none. */
export function spanIn(line: string): { span: Span; rest: string } | null {
  const range = RANGE.exec(line);
  if (range) {
    const start = point(range[1]);
    const current = new RegExp(`^${NOW}$`, "iu").test(range[2].trim());
    const end = current ? null : point(range[2]);
    return { span: { startYear: start.year, startMonth: start.month, endYear: end?.year ?? null, endMonth: end?.month ?? null, current }, rest: tidy(line.replace(range[0], " ")) };
  }
  const since = SINCE.exec(line);
  if (since) {
    const start = point(since[1]);
    return { span: { ...NO_SPAN, startYear: start.year, startMonth: start.month, current: true }, rest: tidy(line.replace(since[0], " ")) };
  }
  const single = SINGLE.exec(line);
  if (!single) return null;
  const at = point(single[1]);
  return { span: { ...NO_SPAN, endYear: at.year, endMonth: at.month }, rest: tidy(line.replace(single[0], " ")) };
}
