import { describe, expect, it } from "vitest";

import { closesAtOf, closing, closingDateInText, closingDay } from "./closing-date";

const NOW = new Date("2026-10-01T09:00:00Z");
const read = (text: string) => closingDateInText(text, NOW);

describe("closingDateInText (hunt)", () => {
  it("reads the date after the words postings use, in English", () => {
    expect(read("Apply by 15 October 2026 with your CV.")).toBe("2026-10-15");
    expect(read("Closing date: 15th of October, 2026")).toBe("2026-10-15");
    expect(read("Deadline for applications: October 15, 2026")).toBe("2026-10-15");
    expect(read("Applications close on Oct. 15 2026 at midnight")).toBe("2026-10-15");
    expect(read("Kigali · Full time · Apply by 2026-10-15")).toBe("2026-10-15");
    expect(read("Applications must be received no later than 15/10/2026.")).toBe("2026-10-15");
    expect(read("Submit by 15.10.26")).toBe("2026-10-15");
  });

  it("reads it in French, with or without accents", () => {
    expect(read("Date limite de dépôt : 15 octobre 2026")).toBe("2026-10-15");
    expect(read("Les candidatures sont reçues jusqu’au 1er décembre 2026.")).toBe("2026-12-01");
    expect(read("Clôture des candidatures : 3 février 2027")).toBe("2027-02-03");
    expect(read("Envoyez votre dossier au plus tard le 20 aout 2026")).toBe("2026-08-20");
  });

  it("takes the first such day from today on when the year is missing", () => {
    expect(read("Apply before 15 October")).toBe("2026-10-15");
    expect(read("Send your CV to jobs@example.org before 15 October.")).toBe("2026-10-15");
    expect(read("Applications reach us not later than 15th October")).toBe("2026-10-15");
    expect(read("Deadline: 5 January")).toBe("2027-01-05");
    expect(read("Deadline: 1 October")).toBe("2026-10-01");
  });

  it("reads numbers day first, and month first only when nothing else fits", () => {
    expect(read("Closing date 03/11/2026")).toBe("2026-11-03");
    expect(read("Closing date 11/23/2026")).toBe("2026-11-23");
  });

  it("says nothing without a cue, a real day, or a believable year", () => {
    expect(read("We were founded on 15 October 2019 and have grown since.")).toBeNull();
    expect(read("Posted 2026-09-28. Great team, great pay.")).toBeNull();
    expect(read("Deadline: 31 February 2027")).toBeNull();
    expect(read("Deadline: 15 October 2031")).toBeNull();
    expect(read("We have a tight deadline culture and ship weekly.")).toBeNull();
    expect(read("")).toBeNull();
  });

  it("looks past a cue with no date to the next one", () => {
    expect(read("We never miss a deadline. Applications close 20 Nov 2026.")).toBe("2026-11-20");
  });

  it("keeps a day that has passed, so a closed posting can be told", () => {
    expect(read("Apply by 20 September 2026")).toBe("2026-09-20");
  });
});

describe("closingDay", () => {
  it("keeps the day as the source wrote it, whatever the time and zone", () => {
    expect(closingDay("2026-10-15")).toBe("2026-10-15");
    expect(closingDay("2026-10-15T23:59:00+02:00")).toBe("2026-10-15");
    expect(closingDay("2026-10-15T00:30:00-05:00")).toBe("2026-10-15");
  });

  it("reads other date strings, and answers null for anything else", () => {
    expect(closingDay("15 Oct 2026 12:00 GMT")).toBe("2026-10-15");
    expect(closingDay("soon")).toBeNull();
    expect(closingDay("")).toBeNull();
    expect(closingDay(null)).toBeNull();
    expect(closingDay(20261015)).toBeNull();
    expect(closingDay("2026-13-40")).toBeNull();
  });
});

describe("closesAtOf", () => {
  it("prefers the source's day to the text's", () => {
    expect(closesAtOf({ closesAt: "2026-10-20", description: "Apply by 15 October 2026" }, NOW)).toEqual(new Date("2026-10-20T00:00:00Z"));
    expect(closesAtOf({ closesAt: null, description: "Apply by 15 October 2026" }, NOW)).toEqual(new Date("2026-10-15T00:00:00Z"));
    expect(closesAtOf({ description: "A great job." }, NOW)).toBeNull();
  });
});

describe("closing", () => {
  const on = (day: string) => closing(new Date(`${day}T00:00:00Z`), NOW, "UTC");

  it("says how long is left, and when that's soon", () => {
    expect(on("2026-10-01")).toEqual({ text: "Closes today", soon: true, closed: false });
    expect(on("2026-10-02")).toEqual({ text: "Closes tomorrow", soon: true, closed: false });
    expect(on("2026-10-04")).toEqual({ text: "Closes in 3 days", soon: true, closed: false });
    expect(on("2026-10-11")).toEqual({ text: "Closes in 10 days", soon: false, closed: false });
    expect(on("2026-12-24")).toEqual({ text: "Closes 24 Dec", soon: false, closed: false });
  });

  it("says a passed day closed", () => {
    expect(on("2026-09-28")).toEqual({ text: "Closed 28 Sep", soon: false, closed: true });
  });

  it("counts days in the user's time zone", () => {
    // Late on 30 September in Los Angeles, 1 October already in UTC.
    expect(closing(new Date("2026-10-01T00:00:00Z"), new Date("2026-10-01T03:00:00Z"), "America/Los_Angeles").text).toBe("Closes tomorrow");
  });
});
