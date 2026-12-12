import { describe, expect, it } from "vitest";

import { implicitTls, MAILBOX_PRESETS, microsoftRedirectProblem } from "./presets";

describe("mailbox presets (hunt)", () => {
  it("know which ports are encrypted from the start", () => {
    expect([993, 465].map(implicitTls)).toEqual([true, true]);
    expect([143, 587, 25].map(implicitTls)).toEqual([false, false, false]);
    for (const preset of MAILBOX_PRESETS) expect(preset.id).toBeTruthy();
  });
});

describe("microsoftRedirectProblem", () => {
  it("is fine with HTTPS and with http://localhost, as Microsoft is", () => {
    expect(microsoftRedirectProblem("https://hunt.example.org/api/microsoft/callback")).toBeNull();
    expect(microsoftRedirectProblem("http://localhost:3000/api/microsoft/callback")).toBeNull();
  });

  it("says so before Microsoft does: the desktop app's address, a plain http address, or no address at all", () => {
    expect(microsoftRedirectProblem("http://127.0.0.1:47318/api/microsoft/callback")).toContain("app password instead");
    expect(microsoftRedirectProblem("http://192.168.1.20:3000/api/microsoft/callback")).toContain("only HTTPS addresses");
    expect(microsoftRedirectProblem("http://hunt.lan/api/microsoft/callback")).toContain("DOSSIER_PUBLIC_URL");
    expect(microsoftRedirectProblem("not a url")).toContain("isn't a web address");
  });
});
