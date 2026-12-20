import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

import { createTestClient, resetDatabase } from "@/test/db";

import { seedBuiltIns } from "../../prisma/seed/built-ins";
import { seedDemo } from "../../prisma/seed/demo";

import { createDocumentSet, duplicateDocumentSet, listDocumentSets, makeSetAnApplication } from "./document-sets";

const db = vi.hoisted(() => ({ client: undefined as ReturnType<typeof createTestClient> | undefined }));
vi.mock("@/lib/prisma", async () => {
  const { createTestClient } = await import("@/test/db");
  db.client = createTestClient();
  return { prisma: db.client };
});
const started = vi.hoisted(() => vi.fn(async () => "job-1"));
vi.mock("@/lib/jobs/runner", () => ({ startJob: started, defineJob: <T,>(definition: T) => definition }));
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

describe("createDocumentSet", () => {
  it("makes a set, not an application, and starts writing it once", async () => {
    const id = await createDocumentSet({ ...NEW, note: "Relocating in January." });
    const set = await prisma().application.findUniqueOrThrow({ where: { id }, include: { facts: true } });
    expect(set).toMatchObject({ documentsOnly: true, role: "Programme officer", title: "Programme officer", language: "English", status: "DRAFT" });
    expect(set.facts.map((fact) => fact.text)).toEqual(["Relocating in January."]);
    expect(started).toHaveBeenCalledTimes(1);
    expect(started).toHaveBeenCalledWith(expect.anything(), { applicationId: id, write: "both" }, { key: `writing:${id}`, applicationId: id });
  });

  it("titles it with the employer when there is one, and leaves the language to the description", async () => {
    const id = await createDocumentSet({ ...NEW, company: "Zebra Trust", description: "Zebra Trust is hiring." });
    expect(await prisma().application.findUniqueOrThrow({ where: { id } })).toMatchObject({ title: "Programme officer · Zebra Trust", language: "", postingText: "Zebra Trust is hiring." });
  });

  it("wants a role or a description", async () => {
    await expect(createDocumentSet({ ...NEW, role: " " })).rejects.toThrow("Say what kind of role");
    expect(await prisma().application.count({ where: { documentsOnly: true } })).toBe(0);
    expect(started).not.toHaveBeenCalled();
  });
});

describe("listDocumentSets", () => {
  it("lists the sets only, newest change first, with which documents they have and whether one is being written", async () => {
    const tracked = await prisma().application.count();
    await prisma().application.create({ data: { id: "older", documentsOnly: true, title: "Older", role: "Older", documents: { create: { kind: "RESUME", units: [] } }, updatedAt: new Date("2026-09-01T00:00:00Z") } });
    await prisma().application.create({ data: { id: "newer", documentsOnly: true, title: "Newer", role: "Newer", documents: { create: [{ kind: "RESUME", units: [] }, { kind: "COVER_LETTER", units: [] }] }, updatedAt: new Date("2026-09-02T00:00:00Z") } });
    await prisma().job.create({ data: { type: "write-application", applicationId: "older", status: "RUNNING", input: {} } });

    const rows = await listDocumentSets();
    expect(rows.map((row) => row.id)).toEqual(["newer", "older"]);
    expect(rows[0]).toMatchObject({ resume: true, letter: true, writing: false });
    expect(rows[1]).toMatchObject({ resume: true, letter: false, writing: true });
    expect(await prisma().application.count()).toBe(tracked + 2);
  });
});

describe("duplicateDocumentSet", () => {
  it("copies the details, documents and facts, with a fresh history and no chat", async () => {
    await prisma().application.create({
      data: {
        id: "orig",
        documentsOnly: true,
        title: "Programme officer",
        role: "Programme officer",
        tone: "FORMAL",
        language: "French",
        facts: { create: { text: "Speaks Kinyarwanda." } },
        messages: { create: { role: "AI", text: "Here's what I tailored." } },
        documents: { create: { kind: "RESUME", units: [{ id: "summary", label: "Summary", text: "Hello." }], writtenWith: "tailor-resume@12" } },
      },
    });
    const id = await duplicateDocumentSet("orig");
    const copy = await prisma().application.findUniqueOrThrow({ where: { id }, include: { facts: true, messages: true, documents: { include: { versions: true } } } });
    expect(copy).toMatchObject({ documentsOnly: true, title: "Programme officer (copy)", tone: "FORMAL", language: "French" });
    expect(copy.facts.map((fact) => fact.text)).toEqual(["Speaks Kinyarwanda."]);
    expect(copy.messages).toHaveLength(0);
    expect(copy.documents).toHaveLength(1);
    expect(copy.documents[0].units).toEqual([{ id: "summary", label: "Summary", text: "Hello." }]);
    expect(copy.documents[0].versions.map((version) => version.cause)).toEqual(["WRITTEN"]);
    // Changing the copy leaves the original alone.
    await prisma().document.update({ where: { id: copy.documents[0].id }, data: { units: [] } });
    expect((await prisma().document.findFirstOrThrow({ where: { applicationId: "orig" } })).units).toHaveLength(1);
  });

  it("copies only a set, never an application", async () => {
    const application = await prisma().application.findFirstOrThrow({ where: { documentsOnly: false } });
    await expect(duplicateDocumentSet(application.id)).rejects.toThrow("no longer exists");
  });
});

describe("makeSetAnApplication", () => {
  it("makes it a Draft on the board with its documents, and names the employer", async () => {
    await prisma().application.create({ data: { id: "to-use", documentsOnly: true, title: "Programme officer", role: "Programme officer", documents: { create: { kind: "RESUME", units: [] } } } });
    await makeSetAnApplication("to-use", { company: "Zebra Trust" });
    const now = await prisma().application.findUniqueOrThrow({ where: { id: "to-use" }, include: { documents: true } });
    expect(now).toMatchObject({ documentsOnly: false, status: "DRAFT", company: "Zebra Trust", title: "Programme officer · Zebra Trust" });
    expect(now.documents).toHaveLength(1);
    await expect(makeSetAnApplication("to-use", { company: "" })).rejects.toThrow("no longer exists");
  });
});
