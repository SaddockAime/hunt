import { describe, expect, it } from "vitest";

import { withoutHidden } from "./without-hidden";

describe("withoutHidden (hunt)", () => {
  it("takes out characters a reader never sees", () => {
    expect(withoutHidden("I\u200b bu\u00adilt\u2060 the\u2063 tool\ufeff\u0000.")).toBe("I built the tool.");
    expect(withoutHidden("Led\u200cger\u200dly\ufe0f \u{e0041}\u{e0042}team\u200e\u202e.")).toBe("Ledgerly team.");
  });

  it("keeps what another script or an emoji needs", () => {
    for (const text of ["\u0645\u06cc\u200c\u062e\u0648\u0627\u0647\u0645", "\u05e9\u05dc\u05d5\u05dd\u200f!", "\u0915\u094d\u200d\u0937", "👩\u200d💻 1\ufe0f\u20e3 ❤\ufe0f", "\u{1f3f4}\u{e0067}\u{e0062}\u{e0073}\u{e0063}\u{e0074}\u{e007f}"]) {
      expect(withoutHidden(text)).toBe(text);
    }
  });

  it("goes through arrays and objects, and leaves other values", () => {
    expect(withoutHidden({ lines: ["a\u200bb"], years: 5, none: null })).toEqual({ lines: ["ab"], years: 5, none: null });
  });
});
