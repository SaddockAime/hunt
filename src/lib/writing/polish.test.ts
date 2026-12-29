import { describe, expect, it } from "vitest";

import { polish } from "./polish";

describe("polish (hunt)", () => {
  it("turns em-dashes into commas, and into an en-dash between numbers", () => {
    expect(polish("I built the tool — and it worked.", "English")).toBe("I built the tool, and it worked.");
    expect(polish("I built the tool—it worked.", "English")).toBe("I built the tool, it worked.");
    expect(polish("From 2019—2021 at Ledgerly.", "English")).toBe("From 2019–2021 at Ledgerly.");
    expect(polish("It shipped on time —.", "English")).toBe("It shipped on time.");
  });

  it("takes off a dash used as a list mark, Markdown emphasis and doubled spaces", () => {
    expect(polish("— First point\n— Second", "English")).toBe("First point\nSecond");
    expect(polish("I led **three** teams and *one* project  well .", "English")).toBe("I led three teams and one project well.");
    // A multiplication isn't emphasis.
    expect(polish("2 * 3 * 4 = 24", "English")).toBe("2 * 3 * 4 = 24");
  });

  it("makes a spaced en-dash between words a comma in a letter, and leaves it in a resume", () => {
    expect(polish("Ledgerly – a payments company – hired me.", "English")).toBe("Ledgerly, a payments company, hired me.");
    expect(polish("Ledgerly – Payments", "English", "resume")).toBe("Ledgerly – Payments");
  });

  it("gives French its spacing and quotes, without touching links or times", () => {
    expect(polish('Pourquoi ce poste? Parce que "Ledgerly" compte: voici.', "French")).toBe("Pourquoi ce poste\u00a0? Parce que «\u00a0Ledgerly\u00a0» compte\u00a0: voici.");
    expect(polish("Voir https://ledgerly.example à 10:30.", "French")).toBe("Voir https://ledgerly.example à 10:30.");
    // Already right stays right.
    const right = "Disponible\u00a0? Oui\u00a0!";
    expect(polish(right, "French")).toBe(right);
  });

  it("makes spaces and hyphens nobody types plain ones, keeping numbers and French spacing", () => {
    expect(polish("I built\u00a0the\u202ftool\u2003today, a self\u2011service one.", "English")).toBe("I built the tool today, a self-service one.");
    expect(polish("We saved 12\u00a0000 hours.", "English")).toBe("We saved 12\u00a0000 hours.");
    expect(polish("Une\u00a0équipe de 12\u202f000.", "French")).toBe("Une\u00a0équipe de 12\u202f000.");
  });

  it("never changes a word", () => {
    const text = "I am passionate about leveraging synergies.";
    expect(polish(text, "English")).toBe(text);
    expect(polish("", "English")).toBe("");
  });
});
