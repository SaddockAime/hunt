import { getRedirectUrl } from "next/experimental/testing/server";
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { proxy } from "./proxy";

// hunt: the front door (app/home) for a copy with no password yet, and for the desktop app, which signs itself in.

const state = vi.hoisted(() => ({ passwordSet: false, desktop: false }));
vi.mock("@/lib/auth/password-store", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/auth/password-store")>()), passwordIsSet: () => state.passwordSet }));
vi.mock("@/lib/desktop", () => ({ isDesktopApp: () => state.desktop }));
vi.mock("@/lib/env", () => ({ env: { DOSSIER_SECRET: "a".repeat(32), DOSSIER_PASSWORD: "correct horse" } }));

const request = (path: string) => new NextRequest(`http://localhost:3000${path}`);

beforeEach(() => {
  state.passwordSet = false;
  state.desktop = false;
});

describe("the front door before a password is chosen", () => {
  it("shows a new copy's address the front door, which leads to the first-run page", async () => {
    const response = await proxy(request("/"));
    expect(response.headers.get("x-middleware-rewrite")).toBe("http://localhost:3000/home");
    expect(response.headers.get("content-security-policy")).toContain("script-src");
    // Not a redirect: the address stays "/".
    expect(response.headers.get("location")).toBeNull();
    expect((await proxy(request("/home"))).headers.get("x-middleware-next")).toBe("1");
    expect((await proxy(request("/first-run"))).headers.get("x-middleware-next")).toBe("1");
  });

  it("still sends every other page to the first-run page, and API calls get a 401", async () => {
    expect(getRedirectUrl(await proxy(request("/applications")))).toBe("http://localhost:3000/first-run");
    expect((await proxy(request("/api/pdf/1"))).status).toBe(401);
  });
});

describe("the desktop app", () => {
  it("goes straight to sign-in, as before, with no front door", async () => {
    state.desktop = true;
    expect(getRedirectUrl(await proxy(request("/")))).toBe("http://localhost:3000/first-run");
    state.passwordSet = true;
    expect(getRedirectUrl(await proxy(request("/")))).toBe("http://localhost:3000/login");
  });
});
