import { describe, expect, it } from "vitest";

import { NO_EM_DASHES, writingStyle } from "./prompt-parts";

describe("writingStyle (hunt)", () => {
  it("gives the general rules, the language's conventions and the phrases to leave out", () => {
    const french = writingStyle("French");
    expect(french).toContain("Vary sentence length");
    expect(french).toContain(NO_EM_DASHES);
    expect(french).toContain("Vouvoyez le lecteur");
    expect(french).toContain('"Je me permets de"');
    expect(french).not.toContain('"passionate about"');
    expect(writingStyle(null)).toContain('"passionate about"');
  });

  it("gives a resume its own rules, without those on rhythm: its bullets start alike, with a verb", () => {
    const resume = writingStyle("English", { resume: true });
    expect(resume).toContain(NO_EM_DASHES);
    expect(resume).toContain('"spearheaded"');
    expect(resume).toContain('"proven track record"');
    expect(resume).not.toContain("Vary sentence length");
    expect(writingStyle("English", { resume: true, voice: "I write short." })).toContain("For the summary only.");
  });

  it("adds the candidate's own writing to match, without its facts", () => {
    expect(writingStyle("English", { voice: "  I write short. I mean it.  " })).toContain("<their-writing>\nI write short. I mean it.\n</their-writing>");
    expect(writingStyle("English", { voice: "   " })).not.toContain("<their-writing>");
  });

  it("has only the general rules for a language without a pack", () => {
    const other = writingStyle("Klingon");
    expect(other).toContain("write as a native speaker would");
    expect(other).not.toContain("Leave out these phrases");
  });
});
