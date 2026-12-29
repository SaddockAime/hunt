import { mkdir, mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

import { runAsEveryone } from "@/lib/current-user";
import { buildExport } from "@/lib/data-export";
import { importExport, parseExport } from "@/lib/data-import";
import { createTestClient, resetDatabase, TEST_PROFILE_ID, TEST_USER_ID } from "@/test/db";

import { seedBuiltIns } from "../../../../prisma/seed/built-ins";
import { seedDemo } from "../../../../prisma/seed/demo";

import { deleteEverything } from "./actions";

const db = vi.hoisted(() => ({ client: undefined as ReturnType<typeof createTestClient> | undefined }));
vi.mock("@/lib/prisma", async () => {
  const { createTestClient } = await import("@/test/db");
  db.client = createTestClient();
  return { prisma: db.client };
});
vi.mock("@/lib/auth/session", () => ({
  getSession: async () => ({ userId: "owner", email: "owner@example.org", admin: true, persistent: false, issuedAt: new Date(), expiresAt: new Date(Date.now() + 60_000) }),
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
const redirected = vi.hoisted(() => ({ to: "" }));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    redirected.to = to;
    throw Object.assign(new Error("NEXT_REDIRECT"), { digest: `NEXT_REDIRECT;replace;${to};307;` });
  },
  unstable_rethrow: (error: unknown) => {
    if ((error as { digest?: string }).digest?.startsWith("NEXT_REDIRECT")) throw error;
  },
}));
const dataDir = vi.hoisted(() => ({ path: "" }));
vi.mock("@/lib/env", () => ({ env: { get DOSSIER_DATA_DIR() { return dataDir.path; }, DOSSIER_SECRET: "s".repeat(32) } }));

const prisma = () => db.client!;
const now = new Date(2026, 8, 28, 12);
const snapshot = async () => JSON.stringify({ ...(await buildExport(prisma(), { now })), exportedAt: null });

/** The snapshot with each row's id, and each mention of it, replaced by the order it first appears in. */
function numbered(exported: string): string {
  // The record is ordered by time and then id, so lines made at the same moment are put in their kind's order.
  const data = JSON.parse(exported) as { applications: { record: { at: string; kind: string }[] }[] };
  for (const application of data.applications) application.record.sort((a, b) => a.at.localeCompare(b.at) || a.kind.localeCompare(b.kind));
  const json = JSON.stringify(data);
  // The rows' own ids, not the names of a document's parts such as "summary".
  const ids = [...new Set([...json.matchAll(/"id":"([\w-]{20,}|first|mine)"/g)].map((match) => match[1]))];
  const number = new Map(ids.map((id, index) => [id, `#${index}`]));
  return json.replace(/(?<=["\\:])[\w-]+(?=["\\])/g, (word) => number.get(word) ?? word);
}

beforeEach(async () => {
  dataDir.path = await mkdtemp(path.join(tmpdir(), "dossier-delete-"));
  for (const owner of [TEST_USER_ID, "other"]) {
    await mkdir(path.join(dataDir.path, "downloads", owner), { recursive: true });
    await writeFile(path.join(dataDir.path, "downloads", owner, "pdfs.zip"), "zip");
  }
  redirected.to = "";
  await resetDatabase(prisma());
  await runAsEveryone(() => seedBuiltIns(prisma()));
  await seedDemo(prisma(), { now });
  await prisma().theme.create({ data: { id: "mine", name: "Mine", headFont: "GEIST", bodyFont: "GEIST", accent: "#224466" } });
  await prisma().setting.create({ data: { key: "paper", value: "LETTER" } });
  await prisma().job.create({ data: { type: "refine", key: "refine:x", status: "DONE", input: {} } });
});
afterAll(async () => {
  await rm(dataDir.path, { recursive: true, force: true });
  await prisma().$disconnect();
});

describe("deleteEverything (E10-8)", () => {
  it("wipes all their data and downloads, keeps the built-in themes, and lands on the dashboard", async () => {
    // A saved posting from Find jobs goes too (E14-9).
    await prisma().posting.create({ data: { source: "JSEARCH", externalId: "job-1", savedAt: new Date() } });
    await prisma().postingSearch.create({ data: { source: "JSEARCH", query: {}, postings: [] } });
    // And what the job agent found (E16).
    const candidate = await prisma().agentCandidate.create({ data: { source: "JSEARCH", externalId: "job-1", dedupeKey: "key-1" } });
    const search = await prisma().agentSearch.create({ data: { name: "Design", query: {} } });
    await prisma().agentCandidateSearch.create({ data: { candidateId: candidate.id, searchId: search.id, searchName: "Design" } });
    await prisma().postingScore.create({ data: { source: "JSEARCH", externalId: "job-1", profileId: TEST_PROFILE_ID, score: 80, reasons: [], redFlags: [], scoredWith: "score-posting@1" } });
    // hunt: the companies never shown, and what was found about employers.
    await prisma().blockedCompany.create({ data: { companyKey: "shady deals", name: "Shady Deals" } });
    await prisma().employerCheck.create({ data: { companyKey: "acme", findings: {}, checkedWith: "hunt-employer@1" } });
    await prisma().answer.create({ data: { question: "Salary expectation", answer: "RWF 1,200,000 a month" } });
    // And the sections the user made (#298).
    await prisma().customSection.create({ data: { profileId: TEST_PROFILE_ID, title: "Awards", items: { create: { title: "Best Paper" } } } });
    await expect(deleteEverything({ confirm: "DELETE" })).rejects.toThrow("NEXT_REDIRECT");
    expect(redirected.to).toBe("/");
    const counts = await Promise.all([
      prisma().posting.count(),
      prisma().postingSearch.count(),
      prisma().agentCandidate.count(),
      prisma().postingScore.count(),
      prisma().blockedCompany.count(),
      prisma().employerCheck.count(),
      prisma().application.count(),
      prisma().document.count(),
      prisma().skill.count(),
      prisma().experience.count(),
      prisma().project.count(),
      prisma().certification.count(),
      prisma().publication.count(),
      prisma().customSection.count(),
      prisma().customItem.count(),
      prisma().profileField.count(),
      prisma().setting.count(),
      prisma().job.count(),
      prisma().theme.count({ where: { builtIn: false } }),
    ]);
    expect(counts).toEqual(counts.map(() => 0));
    expect(await prisma().agentSearch.count()).toBe(0);
    expect(await prisma().agentCandidateSearch.count()).toBe(0);
    // hunt: the saved answers for forms.
    expect(await prisma().answer.count()).toBe(0);
    expect(await prisma().theme.count({ where: { builtIn: true } })).toBe(12);
    // Only their own downloads: the other person's stay.
    expect(await readdir(path.join(dataDir.path, "downloads"))).toEqual(["other"]);
  });

  it("does nothing without DELETE typed exactly", async () => {
    expect(await deleteEverything({ confirm: "delete" as "DELETE" })).toMatchObject({ ok: false });
    expect(await prisma().application.count()).toBeGreaterThan(0);
  });

  it("comes back whole from an export (the epic's round trip)", async () => {
    const before = await snapshot();
    const file = parseExport(JSON.stringify(await buildExport(prisma(), { now })));
    await deleteEverything({ confirm: "DELETE" }).catch(() => {});
    expect(await prisma().application.count()).toBe(0);

    if (!file.ok) throw new Error(file.error);
    await importExport(prisma(), file.data);
    // Every row comes back under a new id, so the two are compared with the ids numbered as they appear.
    expect(numbered(await snapshot())).toBe(numbered(before));
  });
});
