// hunt: when a posting stops taking applications, without AI. The source's
// own closing date when it gives one (ReliefWeb's, a page's JSON-LD
// "validThrough"), else a date read from the text after words like "Apply
// by", "Closing date" or "Date limite", in English and French. A calendar
// day, "2026-10-15", the same wherever it's shown. Nothing here asks anyone
// anything.

import { daysUntilCalendarDate, formatShortCalendarDate } from "@/lib/dates";

const MONTHS: Record<string, number> = {
  january: 1, jan: 1, janvier: 1, janv: 1,
  february: 2, feb: 2, fevrier: 2, fevr: 2, fev: 2,
  march: 3, mar: 3, mars: 3,
  april: 4, apr: 4, avril: 4, avr: 4,
  may: 5, mai: 5,
  june: 6, jun: 6, juin: 6,
  july: 7, jul: 7, juillet: 7, juil: 7,
  august: 8, aug: 8, aout: 8,
  september: 9, sept: 9, sep: 9, septembre: 9,
  october: 10, oct: 10, octobre: 10,
  november: 11, nov: 11, novembre: 11,
  december: 12, dec: 12, decembre: 12,
}; // prettier-ignore

// Longest first, so "sept" isn't read as "sep".
const MONTH = `(${Object.keys(MONTHS)
  .sort((a, b) => b.length - a.length)
  .join("|")})`;

/** The words a closing date follows. Lower case, without accents. */
const CUE = new RegExp(
  [
    "apply (?:by|before|no later than|on or before)",
    "applications? (?:close[sd]?|closing|are due|due|deadline|must be (?:received|submitted)|will be accepted until|accepted until|open until)",
    "closing date",
    "closing on",
    "closes on",
    "closes",
    "deadline",
    "submit(?:ted)? (?:by|before|no later than)",
    "no later than",
    "not later than",
    // "Send your CV to jobs@… before 30 January".
    "(?:send|submit|e-?mail)\\b.{0,80}? (?:before|by)",
    "valid through",
    "date limite",
    "date de cloture",
    "cloture des candidatures",
    "au plus tard le",
    "jusqu'au",
    "avant le",
  ].join("|"),
  "g",
);

/** How far after the cue the date may start: "Deadline for applications (Kigali time): 15 October". */
const WINDOW = 70;

const ISO = /\b(\d{4})-(\d{2})-(\d{2})\b/;
const DAY_MONTH = new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th|er)?\\s+(?:of\\s+)?${MONTH}\\b\\.?,?(?:\\s+(\\d{4}))?`);
const MONTH_DAY = new RegExp(`\\b${MONTH}\\b\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b(?:,?\\s+(\\d{4}))?`);
const NUMERIC = /\b(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})\b/;

const pad = (value: number) => String(value).padStart(2, "0");

/** "2026-10-15" when that's a real day, else null. */
function iso(year: number, month: number, day: number): string | null {
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day ? `${year}-${pad(month)}-${pad(day)}` : null;
}

/** A day and month without a year: the first such day from today on. */
function withoutYear(month: number, day: number, now: Date): string | null {
  const year = now.getUTCFullYear();
  const today = now.toISOString().slice(0, 10);
  const thisYear = iso(year, month, day);
  return thisYear && thisYear >= today ? thisYear : (iso(year + 1, month, day) ?? thisYear);
}

/** The first date in `text` (lower case, no accents), and where it starts. */
function firstDate(text: string, now: Date): { at: number; date: string | null } | null {
  const found: { at: number; date: string | null }[] = [];
  const isoMatch = ISO.exec(text);
  if (isoMatch) found.push({ at: isoMatch.index, date: iso(Number(isoMatch[1]), Number(isoMatch[2]), Number(isoMatch[3])) });
  const dayMonth = DAY_MONTH.exec(text);
  if (dayMonth) {
    const [day, month] = [Number(dayMonth[1]), MONTHS[dayMonth[2]]];
    found.push({ at: dayMonth.index, date: dayMonth[3] ? iso(Number(dayMonth[3]), month, day) : withoutYear(month, day, now) });
  }
  const monthDay = MONTH_DAY.exec(text);
  if (monthDay) {
    const [month, day] = [MONTHS[monthDay[1]], Number(monthDay[2])];
    found.push({ at: monthDay.index, date: monthDay[3] ? iso(Number(monthDay[3]), month, day) : withoutYear(month, day, now) });
  }
  const numeric = NUMERIC.exec(text);
  if (numeric) {
    const [first, second] = [Number(numeric[1]), Number(numeric[2])];
    const year = numeric[3].length === 2 ? 2000 + Number(numeric[3]) : Number(numeric[3]);
    // Day first, as most of the world writes it; month first only when it can't be anything else.
    found.push({ at: numeric.index, date: second > 12 && first <= 12 ? iso(year, first, second) : iso(year, second, first) });
  }
  return found.sort((a, b) => a.at - b.at)[0] ?? null;
}

/** Two years either way: anything further is a misread, not a closing date. */
const FAR_DAYS = 730;

/**
 * The day a posting says applications close, "2026-10-15", read from its
 * text; null when it doesn't say, or says it in a way this can't read.
 */
export function closingDateInText(text: string, now = new Date()): string | null {
  const plain = text
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .replace(/[‘’]/g, "'")
    .toLowerCase()
    .replace(/\s+/g, " ");
  for (const cue of plain.matchAll(CUE)) {
    const after = plain.slice(cue.index + cue[0].length, cue.index + cue[0].length + WINDOW);
    const found = firstDate(after, now);
    if (!found?.date) continue;
    if (Math.abs(Date.parse(`${found.date}T00:00:00Z`) - now.getTime()) > FAR_DAYS * 86_400_000) continue;
    return found.date;
  }
  return null;
}

/** "2026-10-15" from what a source gave, a date or a moment ("2026-10-15T23:59:00+02:00"): the day as written there. */
export function closingDay(value: unknown): string | null {
  if (typeof value !== "string" || !value.trim()) return null;
  const written = /^\s*(\d{4})-(\d{2})-(\d{2})(?:$|[T\s])/.exec(value);
  if (written) return iso(Number(written[1]), Number(written[2]), Number(written[3]));
  const parsed = Date.parse(value);
  return Number.isNaN(parsed) ? null : new Date(parsed).toISOString().slice(0, 10);
}

/** A posting's closing day as the database keeps it: the source's own, else the text's. Null when neither says. */
export function closesAtOf(posting: { closesAt?: string | null; description: string }, now = new Date()): Date | null {
  const day = closingDay(posting.closesAt) ?? closingDateInText(posting.description, now);
  return day ? new Date(`${day}T00:00:00Z`) : null;
}

/** Days from today (UTC) until a found posting closes: 0 on its last day, negative once it has closed, null when it doesn't say. */
export function daysLeft(posting: { closesAt?: string | null; description: string }, now = new Date()): number | null {
  const closesAt = closesAtOf(posting, now);
  return closesAt ? daysUntilCalendarDate(closesAt, now, "UTC") : null;
}

/** Closing within this many days is "soon": it's said in the warning colour, and counts for more. */
const CLOSING_SOON_DAYS = 3;

export type Closing = { text: string; soon: boolean; closed: boolean };

/** "Closes in 3 days", "Closes today", "Closed 12 Oct": a closing day in words, for today in the user's time zone. */
export function closing(closesAt: Date, now: Date, timeZone?: string): Closing {
  const days = daysUntilCalendarDate(closesAt, now, timeZone);
  if (days < 0) return { text: `Closed ${formatShortCalendarDate(closesAt, now)}`, soon: false, closed: true };
  const text = days === 0 ? "Closes today" : days === 1 ? "Closes tomorrow" : days <= 30 ? `Closes in ${days} days` : `Closes ${formatShortCalendarDate(closesAt, now)}`;
  return { text, soon: days <= CLOSING_SOON_DAYS, closed: false };
}
