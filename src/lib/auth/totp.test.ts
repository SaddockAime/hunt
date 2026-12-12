import { describe, expect, it } from "vitest";

import { fromBase32, hashRecoveryCode, matchTotp, newRecoveryCodes, newTotpKey, otpauthUrl, stepAt, toBase32, totpCode } from "./totp";

// RFC 6238's SHA-1 test key, "12345678901234567890", in base32.
const RFC_KEY = toBase32(Buffer.from("12345678901234567890"));

describe("TOTP (hunt)", () => {
  it("makes RFC 6238's codes (the last 6 of its 8 digits)", () => {
    expect(totpCode(RFC_KEY, stepAt(59_000))).toBe("287082");
    expect(totpCode(RFC_KEY, stepAt(1_111_111_109_000))).toBe("081804");
    expect(totpCode(RFC_KEY, stepAt(1_234_567_890_000))).toBe("005924");
    expect(totpCode(RFC_KEY, stepAt(2_000_000_000_000))).toBe("279037");
  });

  it("reads base32 back, ignoring case, spaces and padding", () => {
    const key = newTotpKey();
    expect(key).toMatch(/^[A-Z2-7]{32}$/);
    expect(toBase32(fromBase32(key.toLowerCase().replace(/(.{4})/g, "$1 ")))).toBe(key);
    expect(() => fromBase32("not base32!")).toThrow();
  });

  it("accepts the code for now or one step either side, once", () => {
    const now = 1_700_000_000_000;
    const step = stepAt(now);
    expect(matchTotp(RFC_KEY, totpCode(RFC_KEY, step), { now })).toBe(step);
    expect(matchTotp(RFC_KEY, totpCode(RFC_KEY, step - 1), { now })).toBe(step - 1);
    expect(matchTotp(RFC_KEY, totpCode(RFC_KEY, step + 1), { now })).toBe(step + 1);
    expect(matchTotp(RFC_KEY, totpCode(RFC_KEY, step - 2), { now })).toBeNull();
    // Typed with a space, as apps show it.
    const code = totpCode(RFC_KEY, step);
    expect(matchTotp(RFC_KEY, `${code.slice(0, 3)} ${code.slice(3)}`, { now })).toBe(step);
    // Not again once used.
    expect(matchTotp(RFC_KEY, code, { now, after: step })).toBeNull();
    expect(matchTotp(RFC_KEY, "12345", { now })).toBeNull();
    expect(matchTotp(RFC_KEY, "abcdef", { now })).toBeNull();
  });

  it("gives authenticator apps an otpauth address", () => {
    expect(otpauthUrl("ABC", "my server")).toBe("otpauth://totp/hunt%3Amy%20server?secret=ABC&issuer=hunt&algorithm=SHA1&digits=6&period=30");
  });

  it("makes ten different recovery codes, kept only as hashes", () => {
    const codes = newRecoveryCodes();
    expect(codes).toHaveLength(10);
    expect(new Set(codes).size).toBe(10);
    for (const code of codes) expect(code).toMatch(/^[a-z2-9]{4}-[a-z2-9]{4}-[a-z2-9]{4}$/);
    expect(hashRecoveryCode("K7M2 Q9XA")).toBe(hashRecoveryCode("k7m2-q9xa"));
    expect(hashRecoveryCode("k7m2-q9xa")).not.toContain("k7m2");
    // With the file's own salt, the same code is kept differently on every install.
    expect(hashRecoveryCode("k7m2-q9xa", "salt-1")).not.toBe(hashRecoveryCode("k7m2-q9xa"));
    expect(hashRecoveryCode("k7m2-q9xa", "salt-1")).not.toBe(hashRecoveryCode("k7m2-q9xa", "salt-2"));
    expect(hashRecoveryCode("K7M2 Q9XA", "salt-1")).toBe(hashRecoveryCode("k7m2-q9xa", "salt-1"));
  });
});
