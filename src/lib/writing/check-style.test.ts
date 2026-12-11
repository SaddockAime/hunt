import { describe, expect, it } from "vitest";

import { checkStyle } from "./check-style";

const codes = (text: string, language = "English", kind: "letter" | "email" | "resume" = "letter") => checkStyle(text, language, kind).map((flag) => flag.code);

// A letter as a model tends to write it, and one a person might.
const MACHINE =
  "I am thrilled to apply for the Product Designer role. I am passionate about building products that matter. I have leveraged design systems to drive results. I believe my unique skill set aligns with your mission.";
const HUMAN =
  "Your posting says the payments team ships every week and needs designs that keep up. At Northwind I redesigned the checkout in six weeks, and failed payments dropped by a fifth. That's the kind of work I'd like to do with you. My resume has the rest.";

describe("checkStyle (hunt)", () => {
  it("points at the stock phrases in an AI-sounding letter, with a plainer way for each", () => {
    const flags = checkStyle(MACHINE, "English");
    expect(flags.filter((flag) => flag.code === "phrase").map((flag) => flag.words)).toEqual(["I am thrilled to", "passionate about", "leveraged", "aligns with", "unique skill set"]);
    expect(flags.find((flag) => flag.words === "leveraged")?.text).toBe("“leveraged” reads as stock wording. Use \"use\".");
    expect(flags.length).toBeLessThanOrEqual(6);
  });

  it("says nothing about a plain letter a person wrote", () => {
    expect(checkStyle(HUMAN, "English")).toEqual([]);
  });

  it("notices a letter that's all about “I”", () => {
    const text = "I design tools. I lead teams. I like maps. I ship often. The work matters.";
    expect(checkStyle(text, "English").find((flag) => flag.code === "first-person")?.text).toBe("4 of 5 sentences start with “I”. Start some with the work, the company or the result.");
  });

  it("notices sentences that start alike, one that runs on, an even beat, a dash and an exclamation", () => {
    expect(codes("Then we planned. Then we built it. Then we tested. Then we shipped.")).toContain("same-start");
    expect(codes(`At Northwind ${"we worked on many things together ".repeat(8)}for years.`)).toContain("long-sentence");
    expect(codes("We built a tool here. It made our work fast. The team liked it a lot. Our users said thanks. We kept on going then.")).toContain("same-rhythm");
    expect(codes("I built it — fast.")).toContain("dash");
    expect(codes("I would love to join!")).toContain("exclamation");
    expect(codes("It is not only fast but also cheap.")).toContain("not-only");
  });

  it("checks French with its own phrases and its own “I”", () => {
    const flags = checkStyle("Je me permets de vous adresser ma candidature. Dynamique et motivé, je suis passionné par la cartographie.", "French");
    expect(flags.filter((flag) => flag.code === "phrase").map((flag) => flag.words)).toEqual(["Je me permets de", "Dynamique et motivé", "passionné par"]);
    expect(codes("Je conçois. Je dirige. J'aime les cartes. Je livre souvent.", "French")).toContain("first-person");
    // French spacing before a mark isn't an exclamation of its own.
    expect(codes("Le poste me plaît\u00a0! Merci.", "French")).toContain("exclamation");
  });

  it("checks a resume's bullets for phrases and dashes only: bullets start alike, with a verb", () => {
    expect(codes("Led the team.\nLed the launch.\nLed the hiring.\nLed the roadmap.", "English", "resume")).toEqual([]);
    expect(codes("Spearheaded the launch — on time.", "English", "resume")).toEqual(["phrase", "dash"]);
  });

  it("knows only the general signs in a language without a pack", () => {
    expect(codes("Nimefurahi sana!", "Swahili")).toEqual(["exclamation"]);
    expect(codes("I am thrilled to apply.", "Klingon")).toEqual([]);
  });
});
