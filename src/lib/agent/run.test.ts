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

  it("puts postings in the searched place first, so remote ones from anywhere don't take every score (hunt)", () => {
    const kigali = [posting("remote-new", 20, { place: "Remote", remote: true }), posting("kigali-old", 10, { place: "Kigali, rw" }), posting("rwanda", 5, { place: "Rwanda" })];
    const query = { place: "Kigali", country: "rw" };
    expect(roundRobinPostings([kigali], [query]).map((posting) => posting.externalId)).toEqual(["kigali-old", "rwanda", "remote-new"]);
    const poland = posting("poland-newest", 25, { place: "Poland", remote: true });
    const old = posting("kigali-2023", 1, { place: "Kigali, Rwanda", postedAt: "2023-03-23T00:00:00Z" });
    expect(roundRobinPostings([[old, ...kigali]], [query]).at(-1)?.externalId).toBe("kigali-2023");
    expect(roundRobinPostings([[poland, ...kigali]], [query]).map((posting) => posting.externalId)).toEqual(["kigali-old", "rwanda", "remote-new", "poland-newest"]);
    expect(isLocalTo({ place: "Kigali, Rwanda" }, { place: "", country: "rw" })).toBe(true);
    expect(isLocalTo({ place: "Kigali" }, { place: "", country: "" })).toBe(false);
    expect(isLocalTo({ place: "Rwandan border, Uganda" }, { place: "", country: "rw" })).toBe(false);
  });
});
