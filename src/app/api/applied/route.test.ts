import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { getSession } from "@/lib/auth/session";
import { loadApplied } from "@/lib/applied-list";

import { GET } from "./route";

vi.mock("@/lib/auth/session", () => ({ getSession: vi.fn() }));
vi.mock("@/lib/prisma", () => ({ prisma: {} }));
vi.mock("@/lib/time-zone", () => ({ userTimeZone: async () => "Africa/Kigali" }));
vi.mock("@/lib/applied-list", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/applied-list")>()),
  loadApplied: vi.fn(async () => [{ company: "Ledgerly", role: "Designer", sentOn: "2026-11-03", how: "On their site", link: "https://ledgerly.example", status: "Interview", lastChange: "2026-11-15" }]),
}));

const get = () => GET(new NextRequest("http://localhost:3000/api/applied"), undefined);

beforeEach(() => {
  vi.mocked(getSession).mockResolvedValue({ userId: "owner", email: "owner@example.org", admin: false, persistent: false, issuedAt: new Date(), expiresAt: new Date() });
});

describe("GET /api/applied (hunt)", () => {
  it("downloads where the user applied as a dated CSV, in their time zone", async () => {
    const response = await get();
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("text/csv; charset=utf-8");
    expect(response.headers.get("content-disposition")).toMatch(/^attachment; filename="hunt-applied-\d{4}-\d{2}-\d{2}\.csv"/);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(loadApplied).toHaveBeenCalledWith("Africa/Kigali");
    expect(await response.text()).toContain("Ledgerly,Designer,2026-11-03,On their site,https://ledgerly.example,Interview,2026-11-15");
  });

  it("needs a session", async () => {
    vi.mocked(getSession).mockResolvedValue(null);
    expect((await get()).status).toBe(401);
  });
});
