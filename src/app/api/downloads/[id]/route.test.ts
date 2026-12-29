import { mkdir, mkdtemp, readdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { getSession } from "@/lib/auth/session";
import { runAs } from "@/lib/current-user";
import { getJob } from "@/lib/jobs/runner";

import { GET } from "./route";

vi.mock("@/lib/auth/session", () => ({ getSession: vi.fn() }));
vi.mock("@/lib/prisma", () => ({ prisma: {} }));
vi.mock("@/lib/jobs/runner", () => ({ getJob: vi.fn(), defineJob: <T,>(definition: T) => definition }));
const dataDir = vi.hoisted(() => ({ path: "" }));
vi.mock("@/lib/env", () => ({ env: { get DOSSIER_DATA_DIR() { return dataDir.path; } } }));

const get = (id: string) => GET(new NextRequest(`http://localhost:3000/api/downloads/${id}`), { params: Promise.resolve({ id }) });
const done = { id: "job-1", type: "zip-pdfs", status: "DONE", step: null, error: null, result: { file: "abc-123.zip", fileName: "dossier-pdfs-2026-09-28.zip", documents: 2 } } as const;

beforeEach(async () => {
  dataDir.path = await mkdtemp(path.join(tmpdir(), "dossier-downloads-"));
  await mkdir(path.join(dataDir.path, "downloads", "owner"), { recursive: true });
  await writeFile(path.join(dataDir.path, "downloads", "owner", "abc-123.zip"), "PK zip");
  vi.mocked(getSession).mockResolvedValue({ userId: "owner", email: "owner@example.org", admin: false, persistent: false, issuedAt: new Date(), expiresAt: new Date() });
  vi.mocked(getJob).mockResolvedValue(done);
});

describe("GET /api/downloads/[id] (E10-5)", () => {
  it("hands over the zip once, then removes it", async () => {
    const response = await get("job-1");
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("application/zip");
    expect(response.headers.get("content-disposition")).toContain('filename="dossier-pdfs-2026-09-28.zip"');
    expect(await response.text()).toBe("PK zip");
    expect(await readdir(path.join(dataDir.path, "downloads", "owner"))).toEqual([]);
    expect((await get("job-1")).status).toBe(410);
  });

  it("keeps the zip when the connection drops before it has been read, so the download can be started again", async () => {
    const response = await get("job-1");
    const reader = response.body!.getReader();
    expect((await reader.read()).done).toBe(false);
    // The browser gave up here.
    await reader.cancel();
    expect(await readdir(path.join(dataDir.path, "downloads", "owner"))).toEqual(["abc-123.zip"]);
    expect((await get("job-1")).status).toBe(200);
  });

  it("looks only in the signed-in person's own folder", async () => {
    expect((await runAs("someone-else", () => get("job-1"))).status).toBe(410);
    expect(await readdir(path.join(dataDir.path, "downloads", "owner"))).toEqual(["abc-123.zip"]);
  });

  it("serves nothing but finished zip jobs", async () => {
    vi.mocked(getJob).mockResolvedValue({ ...done, type: "refine" });
    expect((await get("job-1")).status).toBe(404);
    vi.mocked(getJob).mockResolvedValue({ ...done, status: "RUNNING" });
    expect((await get("job-1")).status).toBe(404);
    vi.mocked(getJob).mockResolvedValue({ ...done, result: { ...done.result, file: "../../etc/passwd" } });
    expect((await get("job-1")).status).toBe(404);
  });
});
