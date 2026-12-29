import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { getSession } from "@/lib/auth/session";
import { importExport, parseExport } from "@/lib/data-import";
import { freezeSentApplications } from "@/lib/frozen-copy";
import { cancelJob } from "@/lib/jobs/runner";

import { POST } from "./route";

vi.mock("@/lib/auth/session", () => ({ getSession: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/prisma", () => ({ prisma: { job: { findMany: vi.fn(async () => [{ id: "job-1" }]) } } }));
vi.mock("@/lib/jobs/runner", () => ({ cancelJob: vi.fn() }));
const summary = { applications: 2, roles: 3, skills: 7, themes: 0, notes: 1 };
vi.mock("@/lib/frozen-copy", () => ({ freezeSentApplications: vi.fn() }));
vi.mock("@/lib/data-import", () => ({
  parseExport: vi.fn(() => ({ ok: true, data: { exportedAt: new Date("2026-09-27T10:00:00Z") } })),
  summarizeExport: vi.fn(() => summary),
  currentSummary: vi.fn(async () => ({ ...summary, applications: 9 })),
  importExport: vi.fn(),
}));

const post = (query = "", headers: Record<string, string> = {}) =>
  POST(
    new NextRequest(`http://localhost:3000/api/import${query}`, {
      method: "POST",
      body: "{}",
      headers: { origin: "http://localhost:3000", host: "localhost:3000", ...headers },
    }),
    undefined,
  );

beforeEach(() => {
  vi.mocked(getSession).mockResolvedValue({ userId: "owner", email: "owner@example.org", admin: false, persistent: false, issuedAt: new Date(), expiresAt: new Date() });
  vi.mocked(importExport).mockClear();
  vi.mocked(freezeSentApplications).mockClear();
  vi.mocked(cancelJob).mockClear();
});

describe("POST /api/import (E10-6)", () => {
  it("says what a file would replace, changing nothing", async () => {
    const response = await post("?preview=1");
    expect(await response.json()).toEqual({ incoming: summary, current: { ...summary, applications: 9 }, exportedAt: "2026-09-27T10:00:00.000Z" });
    expect(importExport).not.toHaveBeenCalled();
    expect(cancelJob).not.toHaveBeenCalled();
  });

  it("stops running tasks, then imports and keeps what sent applications were sent with", async () => {
    const order: string[] = [];
    vi.mocked(cancelJob).mockImplementationOnce(async () => void order.push("cancel"));
    vi.mocked(importExport).mockImplementationOnce(async () => void order.push("import"));
    vi.mocked(freezeSentApplications).mockImplementationOnce(async () => (order.push("freeze"), 0));
    const response = await post();
    expect(await response.json()).toEqual({ incoming: summary });
    expect(order).toEqual(["cancel", "import", "freeze"]);
  });

  it("says nothing was changed when the import itself fails, and that tasks were stopped", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(importExport).mockRejectedValueOnce(new Error("constraint"));
    const response = await post();
    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ error: "The import didn't work, and nothing was changed. Tasks that were running were stopped." });
    expect(freezeSentApplications).not.toHaveBeenCalled();
  });

  it("refuses a file that isn't an export", async () => {
    vi.mocked(parseExport).mockReturnValueOnce({ ok: false, error: "That file isn't a Dossier export." });
    const response = await post();
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: "That file isn't a Dossier export." });
    expect(importExport).not.toHaveBeenCalled();
  });

  it("refuses a file over the size limit before reading it", async () => {
    vi.mocked(parseExport).mockClear();
    const response = await post("", { "content-length": String(11 * 1024 * 1024) });
    expect(response.status).toBe(413);
    expect(parseExport).not.toHaveBeenCalled();
  });

  it("refuses other sites and signed-out visitors", async () => {
    expect((await post("", { origin: "https://evil.example" })).status).toBe(403);
    vi.mocked(getSession).mockResolvedValue(null);
    expect((await post()).status).toBe(401);
  });
});
