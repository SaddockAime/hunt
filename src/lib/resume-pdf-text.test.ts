import { describe, expect, it } from "vitest";

import { gutterOf, layoutText, type Page, type Piece } from "./resume-pdf-text";

/** A piece as a PDF places it: about half as wide as it is tall, per letter. */
const at = (x: number, y: number, text: string, size = 10): Piece => ({ x, y, text, size, width: text.length * size * 0.5 });
const page = (pieces: Piece[], links: Page["links"] = []): Page => ({ width: 600, pieces, links });

/** A resume with a sidebar, whose lines fall between the main column's. */
const TWO_COLUMNS = page(
  [
    at(40, 700, "Aline Uwase", 20),
    at(400, 706, "CONTACT"),
    at(400, 694, "aline@example.com"),
    at(400, 682, "linkedin.com/in/aline-uwase-"),
    at(400, 670, "a91"),
    at(40, 660, "EXPERIENCE"),
    at(400, 652, "SKILLS"),
    at(40, 640, "Acme"),
    at(300, 640, "Nurse"),
    at(400, 640, "Triage, Wound care,"),
    at(400, 628, "Vaccination"),
    at(45, 620, "•", 6),
    at(60, 620, "Cared for forty patients on the night ward and trained"),
    at(60, 608, "two new colleagues."),
  ],
  [{ url: "https://linkedin.com/in/aline-uwase-a91", box: [400, 668, 545, 692] }],
);

describe("reading a PDF resume by its layout (hunt)", () => {
  it("reads the main column whole, then the sidebar, undoing wrapped lines", () => {
    expect(layoutText([TWO_COLUMNS]).split("\n").filter(Boolean)).toEqual([
      "Aline Uwase",
      "EXPERIENCE",
      "Acme | Nurse",
      "• Cared for forty patients on the night ward and trained two new colleagues.",
      "CONTACT",
      "aline@example.com",
      "linkedin.com/in/aline-uwase-a91",
      "SKILLS",
      "Triage, Wound care, Vaccination",
      "All links",
      "https://linkedin.com/in/aline-uwase-a91",
    ]);
  });

  it("doesn't take dates set to the right of each job for a column", () => {
    const rows = [700, 660, 620, 580, 540].flatMap((y) => [at(40, y, "Ikaze Labs, Software Engineer"), at(450, y, "2021 - 2023"), at(40, y - 14, "Built the dashboard")]);
    expect(gutterOf(page(rows))).toBeNull();
    expect(layoutText([page(rows)])).toContain("Ikaze Labs, Software Engineer | 2021 - 2023");
  });
});
