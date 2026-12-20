import { describe, expect, it } from "vitest";

import { WHERE_TAGLINE, whereHuntRuns } from "./where-hunt-runs";

describe("where hunt runs (hunt)", () => {
  it("is the computer itself when opened at localhost, with or without a port", () => {
    for (const host of ["localhost", "localhost:3000", "127.0.0.1:3100", "[::1]:3000", "LOCALHOST"]) expect(whereHuntRuns(host)).toBe("computer");
  });

  it("is a server at any other address", () => {
    for (const host of ["hunt.example.org", "hunt.example.org:443", "192.168.1.20:3000", "my-computer.tail1234.ts.net", "localhost.example.org"]) expect(whereHuntRuns(host)).toBe("server");
  });

  it("is a server when nothing says (a request without a host)", () => {
    expect(whereHuntRuns(null)).toBe("server");
    expect(whereHuntRuns("")).toBe("server");
  });

  it("has a line for each", () => {
    expect(WHERE_TAGLINE.computer).toContain("computer");
    expect(WHERE_TAGLINE.server).toContain("server");
  });
});
