import { describe, expect, it, vi } from "vitest";

import { PRINT_TOKEN_LIFETIME_SECONDS, printTokenUser, signPrintToken, verifyPrintToken } from "./print-token";

vi.mock("@/lib/env", () => ({ env: { DOSSIER_SECRET: "a".repeat(32) } }));

describe("print tokens", () => {
  it("open the page they were made for", async () => {
    const token = await signPrintToken("/print/base", "user-1");
    expect(await verifyPrintToken(token, "/print/base")).toBe(true);
  });

  it("don't open any other page", async () => {
    const token = await signPrintToken("/print/base", "user-1");
    expect(await verifyPrintToken(token, "/print/resume/1")).toBe(false);
    expect(await verifyPrintToken(token, "/print/base/")).toBe(false);
  });

  it("expire after a minute", async () => {
    const token = await signPrintToken("/print/base", "user-1");
    const later = new Date(Date.now() + (PRINT_TOKEN_LIFETIME_SECONDS + 1) * 1000);
    expect(await verifyPrintToken(token, "/print/base", { now: later })).toBe(false);
  });

  it("need the server's secret", async () => {
    const forged = await signPrintToken("/print/base", "user-1", "b".repeat(32));
    expect(await verifyPrintToken(forged, "/print/base")).toBe(false);
    expect(await verifyPrintToken("garbage", "/print/base")).toBe(false);
    expect(await verifyPrintToken(null, "/print/base")).toBe(false);
  });

  it("say whose data they open, and nobody's when forged or missing", async () => {
    expect(await printTokenUser(await signPrintToken("/print/base", "user-1"))).toBe("user-1");
    expect(await printTokenUser(await signPrintToken("/print/base", "user-1", "b".repeat(32)))).toBeNull();
    expect(await printTokenUser("garbage")).toBeNull();
    expect(await printTokenUser(null)).toBeNull();
  });
});
