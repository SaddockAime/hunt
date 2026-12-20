import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

import { createTestClient, resetDatabase } from "@/test/db";

import { seedBuiltIns } from "../../../../prisma/seed/built-ins";
import { seedDemo } from "../../../../prisma/seed/demo";

import { duplicateSet, startDocumentSet, startDocumentSetWithoutAi, turnIntoApplication } from "./actions";

const db = vi.hoisted(() => ({ client: undefined as ReturnType<typeof createTestClient> | undefined }));
vi.mock("@/lib/prisma", async () => {
  const { createTestClient } = await import("@/test/db");
  db.client = createTestClient();
  return { prisma: db.client };
});
vi.mock("@/lib/auth/session", () => ({
  getSession: async () => ({ persistent: false, issuedAt: new Date(), expiresAt: new Date(Date.now() + 60_000) }),
}));
const started = vi.hoisted(() => vi.fn(async () => "job-1"));
vi.mock("@/lib/jobs/runner", () => ({ startJob: started, defineJob: <T,>(definition: T) => definition }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("react", async (importOriginal) => ({ ...(await importOriginal<typeof import("react")>()), cache: <T,>(fn: T) => fn }));

const prisma = () => db.client!;
const now = new Date(2026, 8, 28, 12);
const NEW = { role: "Programme officer", company: "", description: "", link: "", tone: "WARM", language: "", note: "", write: "both" } as const;

beforeEach(async () => {
  await resetDatabase(prisma());
  await seedBuiltIns(prisma());
  await seedDemo(prisma(), { now });
  started.mockClear();
});
afterAll(() => prisma().$disconnect());

describe("startDocumentSet", () => {
  it("makes the set and starts writing, with its link kept, and a link that isn't a web address refused", async () => {
    const result = await startDocumentSet({ ...NEW, link: "zebra.example/jobs/1" });
    if (!result.ok) throw new Error(result.error);
    expect(await prisma().application.findUniqueOrThrow({ where: { id: result.data } })).toMatchObject({ documentsOnly: true, postingUrl: "https://zebra.example/jobs/1" });
    expect(started).toHaveBeenCalledTimes(1);

    const bad = await startDocumentSet({ ...NEW, role: "Data analyst", link: "javascript:alert(1)" });
    expect(bad).toMatchObject({ ok: false, error: expect.stringContaining("doesn't look like a web address") });
    expect(await prisma().application.count({ where: { documentsOnly: true } })).toBe(1);
  });

  it("says what's missing instead of making an empty set", async () => {
    expect(await startDocumentSet({ ...NEW, role: "" })).toMatchObject({ ok: false, error: expect.stringContaining("Say what kind of role") });
    expect(await prisma().application.count({ where: { documentsOnly: true } })).toBe(0);
  });
});

describe("startDocumentSetWithoutAi", () => {
  it("makes a set from the base resume and the letter template, and never starts an AI job", async () => {
    const result = await startDocumentSetWithoutAi({ role: "Programme officer", company: "", description: "", template: "I'm applying for the {role} role at {company}.\n\nBest, {name}" });
    if (!result.ok) throw new Error(result.error);
    const set = await prisma().application.findUniqueOrThrow({ where: { id: result.data }, include: { documents: true } });
    expect(set.documentsOnly).toBe(true);
    expect(set.documents.map((document) => document.kind).sort()).toEqual(["COVER_LETTER", "RESUME"]);
    expect(started).not.toHaveBeenCalled();
  });

  it("wants a role or an employer", async () => {
    expect(await startDocumentSetWithoutAi({ role: "", company: "", description: "", template: "x" })).toMatchObject({ ok: false });
  });
});

describe("duplicateSet and turnIntoApplication", () => {
  it("copies a set, and turns a set into an application that the board can then list", async () => {
    const made = await startDocumentSetWithoutAi({ role: "Programme officer", company: "", description: "", template: "I'm applying for the {role} role." });
    if (!made.ok) throw new Error(made.error);
    const copy = await duplicateSet({ id: made.data });
    if (!copy.ok) throw new Error(copy.error);
    expect(copy.data).not.toBe(made.data);
    expect(await prisma().application.count({ where: { documentsOnly: true } })).toBe(2);

    expect(await turnIntoApplication({ id: copy.data, company: "Zebra Trust" })).toEqual({ ok: true, data: copy.data });
    expect(await prisma().application.findUniqueOrThrow({ where: { id: copy.data } })).toMatchObject({ documentsOnly: false, company: "Zebra Trust", status: "DRAFT" });
    expect(await prisma().application.count({ where: { documentsOnly: true } })).toBe(1);
    // It's no longer a set, so it can't be turned again.
    expect(await turnIntoApplication({ id: copy.data, company: "" })).toMatchObject({ ok: false });
  });
});
