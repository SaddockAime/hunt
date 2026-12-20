import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

import { describe, expect, it } from "vitest";

const ROOT = join(__dirname, "..");
const LISTING = /\.application\.(findMany|findFirst|findFirstOrThrow|count|groupBy|aggregate)\(/g;

/**
 * Queries over applications that leave sets of documents (`documentsOnly`) in
 * on purpose, or can't reach one, each with why. Anything else has to spread
 * TRACKED (src/lib/tracked-only.ts) into its `where`.
 */
const ALLOWED: Record<string, string> = {
  "lib/data-export.ts": "the export holds sets too: they are the user's data",
  "lib/applied-list.ts": "only sent applications, and a set is never sent",
  "lib/applied-before.ts": "only sent applications, and a set is never sent",
  "lib/frozen-copy.ts": "only sent applications, and a set is never sent",
  "lib/google/availability.ts": "only applications with a calendar event, which a set never has",
  "lib/mail/keep.ts": "the second query is mail threads, which a set never has; the first spreads TRACKED",
  "app/(app)/applications/page.tsx": "the second count is of sent applications",
  "app/(app)/applications/[id]/actions.ts": "a guard on one application's id, reached from its own page",
  "lib/google/actions.ts": "a guard on one application's id",
  "lib/google/calendar-data.ts": "the first query is of next interviews, which a set never has; the second spreads TRACKED",
  "lib/applications-data.ts": "the second query reads the ids the first one returned",
  "lib/apply-queue.ts": "every query spreads READY, which holds TRACKED",
  "lib/data-import.ts": "writes and counts the file as it is; the count spreads TRACKED",
};

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (name === "generated" || name === "node_modules") return [];
    if (statSync(path).isDirectory()) return sources(path);
    return /\.(ts|tsx)$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
  });
}

/** The text of the call whose "(" is at `open`, to its matching ")". */
function callAt(text: string, open: number): string {
  let depth = 0;
  for (let at = open; at < text.length; at += 1) {
    if (text[at] === "(") depth += 1;
    if (text[at] === ")" && --depth === 0) return text.slice(open, at + 1);
  }
  return text.slice(open);
}

describe("sets of documents stay out of the tracker", () => {
  it("every list, count and total over applications leaves them out, or says why not", () => {
    const missing: string[] = [];
    for (const file of sources(ROOT)) {
      const name = relative(ROOT, file).replaceAll("\\", "/");
      const text = readFileSync(file, "utf8");
      for (const match of text.matchAll(LISTING)) {
        const call = callAt(text, match.index + match[0].length - 1);
        if (/TRACKED|documentsOnly/.test(call) || name in ALLOWED) continue;
        missing.push(`${name}: ${text.slice(0, match.index).split("\n").length}`);
      }
    }
    expect(missing, "Spread TRACKED (src/lib/tracked-only.ts) into the query's where, or list the file in ALLOWED with why").toEqual([]);
  });

  it("lists only files that still have such a query", () => {
    const stale = Object.keys(ALLOWED).filter((name) => !new RegExp(LISTING.source).test(readFileSync(join(ROOT, name), "utf8")));
    expect(stale).toEqual([]);
  });
});
