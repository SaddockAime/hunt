// How the words someone typed are matched against a posting (hunt): loosely
// enough that nothing likely is left out, and ranked so the closest come first.

/** Other names for the same work, written one way on both sides. */
const SAME: readonly [RegExp, string][] = [
  [/\bprogrammers?\b/g, "developer"],
  [/\bchauffeurs?\b/g, "driver"],
  [/\btutors?\b/g, "teacher"],
  [/\bbook ?keepers?\b/g, "accountant"],
  [/\bwaitress(?:es)?\b/g, "waiter"],
  [/\bhuman resources?\b/g, "hr"],
  [/\b(?:information (?:and communications? )?technology|ict)\b/g, "it"],
  [/\bcustomer (?:care|support)\b/g, "customer service"],
];

const normal = (text: string) =>
  SAME.reduce(
    (result, [pattern, word]) => result.replace(pattern, word),
    text
      .normalize("NFKD")
      .replace(/\p{M}/gu, "")
      .toLowerCase()
      .replace(/[^\p{L}\p{N}+#]+/gu, " ")
      .trim(),
  );

/** Words that say nothing about the work. */
const FILLER = new Set("a an the and of for in at as to with job jobs vacancy vacancies position positions opening openings".split(" "));

const words = (text: string) => normal(text).split(" ").filter((word) => word && !FILLER.has(word));

/** A word without its ending, so "accountant" meets "accounting" and "driver" "driving". */
function stem(word: string): string {
  const shorter = word.replace(/(?<=.{4})(?:ships?|ements?|ments?|ancy|ants?|ings?|ers?|ors?|ists?|ions?|es|e|s)$/, "");
  return shorter === word ? word : stem(shorter);
}

/** Words shared by too many kinds of work to find a job by on their own. */
const GENERAL = new Set(
  "manager officer assistant specialist coordinator consultant analyst engineer technician supervisor director executive representative agent associate staff worker senior junior lead head principal intern trainee graduate level entry mid technical"
    .split(" ")
    .map(stem),
);

const has = (text: readonly string[], word: string) => text.some((entry) => entry === word || stem(entry) === stem(word) || (word.length >= 3 && entry.startsWith(word)));

/** "accountant or cashier", "driver, cleaner": each asked for on its own. */
export function alternatives(keywords: string): string[] {
  const parts = keywords
    .split(/\s*(?:[,;|]|\s\/\s|\bor\b|\bou\b)\s*/i)
    .map((part) => part.trim())
    .filter((part) => words(part).length > 0);
  return parts.length > 0 ? parts : [keywords.trim()];
}

type Words = { title: string; company: string; description?: string };

/**
 * Whether a posting is worth showing for these words: all of them in its
 * title or employer, or one that names the work in its title ("teller" for
 * "bank teller"). No words match everything.
 */
export function matchesWords(posting: Words, keywords: string): boolean {
  const title = words(posting.title);
  const both = [...title, ...words(posting.company)];
  return alternatives(keywords).some((part) => {
    const asked = words(part);
    return asked.every((word) => has(both, word)) || asked.some((word) => !GENERAL.has(stem(word)) && has(title, word));
  });
}

/** How close a posting is to the words: higher comes first. */
export function relevance(posting: Words, keywords: string): number {
  const title = words(posting.title);
  const company = words(posting.company);
  const description = words(posting.description ?? "");
  return Math.max(
    ...alternatives(keywords).map((part) => {
      const asked = words(part);
      if (asked.length === 0) return 0;
      let score = 0;
      if (` ${title.join(" ")} `.includes(` ${asked.join(" ")} `)) score += 100;
      if (asked.every((word) => has(title, word))) score += 50;
      if (asked.every((word) => has(title, word) || has(company, word))) score += 20;
      for (const word of asked) {
        const general = GENERAL.has(stem(word));
        if (has(title, word)) score += general ? 3 : 10;
        else if (!general && has(company, word)) score += 5;
        else if (!general && has(description, word)) score += 1;
      }
      return score;
    }),
  );
}
