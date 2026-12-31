import { describe, expect, it } from "vitest";

import { alternatives, matchesWords, relevance } from "./words";

const job = (title: string, company = "Lake Ltd") => ({ title, company });

describe("matching typed words to postings (hunt)", () => {
  it("meets other forms and other names of the same work", () => {
    expect(matchesWords(job("Senior Accountant"), "accounting")).toBe(true);
    expect(matchesWords(job("Chauffeur"), "driver")).toBe(true);
    expect(matchesWords(job("ICT Officer"), "IT officer")).toBe(true);
    expect(matchesWords(job("Human Resources Assistant"), "HR")).toBe(true);
    expect(matchesWords(job("Items Clerk"), "IT")).toBe(false);
  });

  it("needs the word that names the work, not a general one", () => {
    expect(matchesWords(job("Teller"), "bank teller")).toBe(true);
    expect(matchesWords(job("Sales Officer"), "project officer")).toBe(false);
    expect(matchesWords(job("Sales Officer"), "officer")).toBe(true);
    expect(matchesWords(job("Cleaner", "Bank of Kigali"), "bank teller")).toBe(false);
    expect(matchesWords(job("Anything"), "")).toBe(true);
  });

  it("takes each of several kinds of work", () => {
    expect(alternatives("driver, cleaner or cook")).toEqual(["driver", "cleaner", "cook"]);
    expect(matchesWords(job("Cook"), "driver, cleaner or cook")).toBe(true);
  });

  it("ranks the closest first", () => {
    const titles = ["Project Manager", "Office Cleaner", "Project Officer", "Officer, Special Projects"];
    const ranked = titles.toSorted((a, b) => relevance(job(b), "project officer") - relevance(job(a), "project officer"));
    expect(ranked).toEqual(["Project Officer", "Officer, Special Projects", "Project Manager", "Office Cleaner"]);
  });
});
