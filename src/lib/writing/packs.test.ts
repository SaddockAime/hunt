import { describe, expect, it } from "vitest";

import { Tone } from "@/generated/prisma/enums";

import { KNOWN_SIGN_OFFS, packSignOff, signOffFor, stylePack } from "./packs";

describe("style packs (hunt)", () => {
  it("finds a language's pack by its name or its tag, English without one, the general rules for any other", () => {
    expect(stylePack("French").tag).toBe("fr");
    expect(stylePack("fr").tag).toBe("fr");
    expect(stylePack(" kinyarwanda ").tag).toBe("rw");
    expect(stylePack(null).tag).toBe("en");
    expect(stylePack("Klingon")).toMatchObject({ tag: "", signOffs: null, avoid: [] });
  });

  it("closes a letter the way its language does, for each tone", () => {
    expect(signOffFor("English", Tone.WARM)).toBe("Warm regards,");
    expect(signOffFor("French", Tone.FORMAL)).toBe("Veuillez agréer l'expression de mes salutations distinguées.");
    expect(signOffFor("French", Tone.DIRECT, "Bisous,")).toBe("Cordialement,");
    // German takes no comma after its closing.
    expect(signOffFor("German", Tone.FORMAL)).toBe("Mit freundlichen Grüßen");
  });

  it("keeps the AI's closing where hunt has no reviewed one, and the English one when there's none", () => {
    expect(packSignOff("Kinyarwanda", Tone.FORMAL)).toBeNull();
    expect(signOffFor("Swahili", Tone.FORMAL, " Wako mwaminifu, ")).toBe("Wako mwaminifu,");
    expect(signOffFor("Klingon", Tone.DIRECT, "")).toBe("Best,");
  });

  it("knows every closing, to take one out of a paragraph", () => {
    for (const closing of ["Kind regards,", "Cordialement,", "Mit freundlichen Grüßen", "Atentamente,", "Sincerely,"]) expect(KNOWN_SIGN_OFFS).toContain(closing);
  });

  it("matches its phrases as whole words, in any case, and with contractions", () => {
    const english = stylePack("English").avoid;
    const matches = (text: string) => english.filter((entry) => entry.pattern.test(text)).map((entry) => entry.words);
    expect(matches("I'm thrilled to apply. I leveraged Python.")).toEqual(["I am thrilled/excited to", "leverage"]);
    expect(matches("PASSIONATE ABOUT maps")).toEqual(["passionate about"]);
    // Not inside another word.
    expect(matches("The delveries were late; Fosterton is a town.")).toEqual([]);
  });
});
