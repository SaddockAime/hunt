import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { afterAll, describe, expect, it, vi } from "vitest";

// hunt: sessions carry two-step sign-in's mark, so turning it on ends every
// session that got in with the password alone.

const data = vi.hoisted(() => ({ dir: "" }));
vi.mock("@/lib/env", () => ({
  env: {
    DOSSIER_SECRET: "s".repeat(32),
    DOSSIER_PASSWORD: "correct horse",
    get DOSSIER_DATA_DIR() {
      return data.dir;
    },
  },
}));

import { decodeSession, encodeSession, sessionTokenOptions } from "./session";
import { stepAt, totpCode } from "./totp";
import { turnOffTwoStep, turnOnTwoStep } from "./two-step-store";

const KEY = "JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP";
data.dir = mkdtempSync(path.join(tmpdir(), "hunt-session-"));
afterAll(() => rmSync(data.dir, { recursive: true, force: true }));

describe("sessions and two-step sign-in", () => {
  it("ends the sessions made before it was turned on, and those made while it was on once it's off", async () => {
    const before = await encodeSession({ persistent: true }, sessionTokenOptions());
    expect(await decodeSession(before, sessionTokenOptions())).toMatchObject({ persistent: true });

    turnOnTwoStep(KEY, totpCode(KEY, stepAt(Date.now())));
    expect(await decodeSession(before, sessionTokenOptions())).toBeNull();
    const during = await encodeSession({ persistent: false }, sessionTokenOptions());
    expect(await decodeSession(during, sessionTokenOptions())).toMatchObject({ persistent: false });

    turnOffTwoStep();
    expect(await decodeSession(during, sessionTokenOptions())).toBeNull();
    // Off again, the mark is gone: as before two-step sign-in existed, so an update signs nobody out.
    expect(await decodeSession(before, sessionTokenOptions())).toMatchObject({ persistent: true });
  });
});
