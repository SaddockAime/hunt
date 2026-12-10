import { describe, expect, it } from "vitest";

import type { FoundPosting } from "@/lib/job-search/search";

import { isLocalTo, roundRobinPostings } from "./run";

const posting = (id: string, day: number, extra: Partial<FoundPosting> = {}): FoundPosting => ({
  source: "JSEARCH", externalId: id, title: id, company: "Company", place: "Berlin", remote: false,
  salary: "", postedAt: `2026-10-${day}T00:00:00Z`, url: `https://jobs.example/${id}`, via: "", description: "", complete: false, ...extra,
});
const ids = (pages: FoundPosting[][]) => roundRobinPostings(pages).map((posting) => posting.externalId);

describe("round-robin candidate order", () => {
  it("cycles searches in order, newest first within each, without mutating source pages", () => {
    const first = [posting("a-old", 10), posting("a-new", 20), posting("a-mid", 15)];
    const second = [posting("b-old", 11), posting("b-new", 19)];
    expect(ids([first, second])).toEqual(["a-new", "b-new", "a-mid", "b-old", "a-old"]);
    expect(first.map((posting) => posting.externalId)).toEqual(["a-old", "a-new", "a-mid"]);
    expect(second.map((posting) => posting.externalId)).toEqual(["b-old", "b-new"]);
  });

  it("skips overlapping URL identities without spending the second search's turn", () => {
    const shared = posting("shared", 20);
    const alias = posting("alias", 20, { source: "ADZUNA", url: `${shared.url}?utm_source=other` });
    expect(ids([[shared, posting("a", 19)], [alias, posting("b", 18)], [posting("c", 17)]])).toEqual(["shared", "b", "c", "a"]);
  });

  it("also dedupes source/id identities with different URLs and drains unequal or empty searches", () => {
    expect(ids([[], [posting("same", 20), posting("same", 19, { url: "https://other.example/alias" }), posting("b", 18)], [posting("c", 17)]])).toEqual(["same", "c", "b"]);
    expect(ids([[], []])).toEqual([]);
  });

  it("scores what closes within a week before the rest like it, soonest first (hunt)", () => {
    const now = new Date("2026-10-21T09:00:00Z");
    const page = [
      posting("newest", 20),
      posting("closes-in-5", 12, { closesAt: "2026-10-26" }),
      posting("closes-tomorrow", 10, { description: "Apply by 22 October 2026." }),
      posting("closes-next-month", 15, { closesAt: "2026-11-30" }),
      posting("closed", 19, { closesAt: "2026-10-01" }),
    ];
    expect(roundRobinPostings([page], [], now).map((entry) => entry.externalId)).toEqual(["closes-tomorrow", "closes-in-5", "newest", "closed", "closes-next-month"]);
    // The place still comes first: closing soon only orders postings that are otherwise alike.
    const query = { place: "Kigali", country: "rw" };
    const local = posting("kigali", 5, { place: "Kigali" });
    expect(roundRobinPostings([[...page, local]], [query], now)[0].externalId).toBe("kigali");
  });

  it("puts postings in the searched place first, so remote ones from anywhere don't take every score (hunt)", () => {
    const kigali = [posting("remote-new", 20, { place: "Remote", remote: true }), posting("kigali-old", 10, { place: "Kigali, rw" }), posting("rwanda", 5, { place: "Rwanda" })];
    const query = { place: "Kigali", country: "rw" };
    expect(roundRobinPostings([kigali], [query]).map((posting) => posting.externalId)).toEqual(["kigali-old", "rwanda", "remote-new"]);
    const poland = posting("poland-newest", 25, { place: "Poland", remote: true });
    const old = posting("kigali-2023", 1, { place: "Kigali, Rwanda", postedAt: "2023-03-23T00:00:00Z" });
    expect(roundRobinPostings([[old, ...kigali]], [query]).at(-1)?.externalId).toBe("kigali-2023");
    expect(roundRobinPostings([[poland, ...kigali]], [query]).map((posting) => posting.externalId)).toEqual(["kigali-old", "rwanda", "remote-new", "poland-newest"]);
    // Posted long ago but still open by its own closing date: not left for last.
    const open = posting("kigali-2023-open", 1, { place: "Kigali, Rwanda", postedAt: "2023-03-23T00:00:00Z", closesAt: "2026-12-31" });
    expect(roundRobinPostings([[old, open, ...kigali]], [query], new Date("2026-10-21T00:00:00Z")).map((posting) => posting.externalId).slice(-2)).toEqual(["remote-new", "kigali-2023"]);
    expect(isLocalTo({ place: "Kigali, Rwanda" }, { place: "", country: "rw" })).toBe(true);
    expect(isLocalTo({ place: "Kigali" }, { place: "", country: "" })).toBe(false);
    expect(isLocalTo({ place: "Rwandan border, Uganda" }, { place: "", country: "rw" })).toBe(false);
  });
});
