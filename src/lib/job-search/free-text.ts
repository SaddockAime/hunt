import { cityNames } from "./cities";
import { countryCodeFor } from "./countries";
import type { PostedWithin, SearchQuery } from "./search";

// What someone types in the search box, read into a search (hunt): "remote
// accounting jobs in Kigali this week". No AI: only what's plainly said is
// taken out, and the rest is what to look for.

const REMOTE = /(?<![\p{L}])(?:(?:fully )?remote(?:ly)?(?![\p{L}])(?! sensing)|work(?:ing)? from home|wfh(?![\p{L}])|t[ée]l[ée]travail)/giu;

const POSTED: readonly [RegExp, PostedWithin][] = [
  [/\b(?:posted )?(?:today|in the (?:last|past) 24 hours)\b/i, "day"],
  [/\b(?:posted )?(?:in the )?(?:last|past) (?:3|three) days\b/i, "3days"],
  [/\b(?:posted )?(?:this|in the (?:last|past)|last|past) week\b/i, "week"],
  [/\b(?:posted )?(?:this|in the (?:last|past)|last|past) month\b/i, "month"],
];

/** "I am looking for", "find me": how people start. */
const OPENING =
  /^\s*(?:(?:hi|hello|please)[\s,!]+)*(?:(?:i(?:'|’| a)?m |i am )?(?:looking|searching) for|i(?: would|'d|’d)? (?:want|need|like)(?: to (?:work as|be|find|get))?|find(?: me)?|show me|search for|get me|je cherche)(?![\p{L}])/iu;

/** Rwanda's districts and towns that the city list doesn't have. */
const RWANDA = "gasabo kicukiro nyarugenge gicumbi kamonyi ruhango nyanza gisagara nyamagabe nyaruguru rutsiro ngororero nyabihu burera gakenke rulindo gatsibo kayonza kirehe ngoma".split(" ");

/** Where a place counts even without "in" before it: hunt's own part of the world. */
const NEAR_HOME = new Set(["rw", "ke", "ug", "tz", "bi", "cd", "et"]);

const title = (text: string) => text.toLowerCase().replace(/(^|[\s-])(\p{L})/gu, (_, before: string, letter: string) => before + letter.toUpperCase());

/** The country, and the town when it's one, that a few words name; null when they aren't a place. */
function placeNamed(text: string): { place: string; country: string } | null {
  const name = text.trim().toLowerCase();
  // Not two-letter codes: "it" is a kind of work before it's Italy.
  if (name.length < 3 && name !== "uk") return null;
  const country = countryCodeFor(name);
  if (country) return { place: "", country };
  const city = RWANDA.includes(name) ? "rw" : cityNames().get(name);
  // A name two countries share keeps the country as it was.
  return city === undefined ? null : { place: title(name), country: city.includes(" ") ? "" : city };
}

/** Words that lead into a place: "in Kigali", "near Huye". */
const BEFORE_PLACE = /^(?:in|at|near|around|from)$/i;

/** Takes the places out of the words and says where they are. */
function takePlace(words: string[]): { words: string[]; place: string; country: string } {
  let place = "";
  let country = "";
  const bare = (word: string) => word.replace(/[.,;!?]+$/, "");
  for (let size = 3; size >= 1; size--) {
    for (let start = words.length - size; start >= 0; start--) {
      const found = placeNamed(words.slice(start, start + size).map(bare).join(" "));
      if (!found) continue;
      // How many words led into it: "in", or "in the".
      const led = BEFORE_PLACE.test(words[start - 1] ?? "") ? 1 : /^the$/i.test(words[start - 1] ?? "") && BEFORE_PLACE.test(words[start - 2] ?? "") ? 2 : 0;
      // Without "in", only at the end and nearby: "Kigali Serena Hotel" and "Bank of Kigali" are employers.
      const atEnd = start + size === words.length && words[start - 1]?.toLowerCase() !== "of" && (NEAR_HOME.has(found.country) || words.length === size);
      const another = start > 0 && /,$/.test(words[start - 1]) && Boolean(place || country);
      if (!led && !atEnd && !another) continue;
      place ||= found.place;
      country ||= found.country;
      words.splice(start - led, size + led);
      start = Math.min(start, words.length - size + 1);
    }
  }
  return { words, place, country };
}

/** Words that only join what was taken out, left at either end. */
const LOOSE_END = /^(?:a|an|the|any|some|as|in|at|for|and|or|with|of|near|around|posted|role|roles)$/i;

export type SearchText = {
  keywords: string;
  place: string;
  country: string;
  remoteOnly: boolean;
  postedWithin: PostedWithin | null;
};

export function readSearchText(text: string): SearchText {
  let rest = ` ${text} `.replace(/\s+/g, " ");
  const remoteOnly = new RegExp(REMOTE).test(rest);
  rest = rest.replace(REMOTE, " ");
  let postedWithin: PostedWithin | null = null;
  for (const [pattern, value] of POSTED) {
    if (!pattern.test(rest)) continue;
    postedWithin ??= value;
    rest = rest.replace(pattern, " ");
  }
  rest = rest
    .trim()
    .replace(OPENING, " ")
    .replace(/\bwork as\b/gi, " ")
    .replace(/\b(?:entry|mid)[- ]level\b/gi, " ")
    .replace(/\b(?:jobs?|vacanc(?:y|ies)|opportunit(?:y|ies)|openings?|emplois?|postes?)\b/gi, " ");

  const { words, place, country } = takePlace(rest.split(/\s+/).filter(Boolean));
  while (words.length > 0 && LOOSE_END.test(words[0].replace(/[.,;!?]+$/, ""))) words.shift();
  while (words.length > 0 && LOOSE_END.test(words.at(-1)!.replace(/[.,;!?]+$/, ""))) words.pop();
  const keywords = words
    .join(" ")
    .replace(/\s+([,;])/g, "$1")
    .replace(/^[\s,;.!?-]+|[\s,;.!?-]+$/g, "")
    .slice(0, 200);
  return { keywords, place, country, remoteOnly, postedWithin };
}

/** The search with what the text says put over its filters. */
export function withSearchText(query: SearchQuery, text: string): SearchQuery {
  const read = readSearchText(text);
  const moved = read.country !== "" && read.country !== query.country;
  return {
    ...query,
    keywords: read.keywords,
    // A town kept from a filter doesn't go along to another country.
    place: read.place || (moved ? "" : query.place),
    country: read.country || query.country,
    remoteOnly: query.remoteOnly || read.remoteOnly,
    postedWithin: read.postedWithin ?? query.postedWithin,
  };
}
