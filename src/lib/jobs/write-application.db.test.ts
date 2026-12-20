import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

import { MockProvider } from "@/lib/ai/providers/mock";
import { emit } from "@/lib/notifications/notify";
import { createTestClient, resetDatabase } from "@/test/db";

import { WRITE_APPLICATION_STEPS } from "./application-steps";
import { readPosting } from "./read-posting";
import { writeApplicationJob } from "./write-application";

const db = vi.hoisted(() => ({ client: undefined as ReturnType<typeof createTestClient> | undefined }));
vi.mock("@/lib/prisma", async () => {
  const { createTestClient } = await import("@/test/db");
  db.client = createTestClient();
  return { prisma: db.client };
});
const provider = vi.hoisted(() => ({ current: undefined as unknown }));
vi.mock("@/lib/ai", () => ({ getAiProvider: async () => provider.current }));
vi.mock("@/lib/ai/task-options", () => ({ loadTaskOptions: async () => ({ creativity: "BALANCED", strict: true, language: null }) }));
vi.mock("@/lib/profile-data", async () => {
  const { demoProfile } = await import("@/lib/demo-profile");
  return { loadProfile: async () => demoProfile(), loadFactTexts: async () => ["Relocating in January."] };
});
vi.mock("@/lib/settings-data", () => ({
  loadSettings: async () => ({ dateFormat: "DAY_MONTH_YEAR", docLanguage: null, includeRefs: true, strict: true, showDiff: true }),
}));
vi.mock("@/lib/profiles", () => ({
  loadProfileSettings: async () => ({ resumeSections: { order: [], off: [] }, skillOrder: "auto", baseThemeId: null }),
}));
vi.mock("@/lib/notifications/notify", () => ({ emit: vi.fn(async () => 1) }));
vi.mock("./runner", () => ({ defineJob: <T,>(definition: T) => definition }));
// Reading a description is covered by read-posting's own tests: here it answers from code.
const reading = vi.hoisted(() => vi.fn());
vi.mock("./read-posting", () => ({ readPosting: reading }));

const prisma = () => db.client!;
const context = (steps: string[] = []) => ({ id: "test-job", step: async (name: string) => void steps.push(name), signal: new AbortController().signal });

const LETTER = { recipient: "Ledgerly · Hiring team\nAmsterdam", greeting: "Dear Ledgerly team,", paragraphs: [{ label: "Opening", text: "I'd love to join Ledgerly." }], signOff: "Warm regards," };
const RESUME = { summary: "Designer who makes payments calm.", roles: [], projects: [], skills: [], education: [] };

beforeEach(async () => {
  await resetDatabase(prisma());
  vi.mocked(emit).mockClear();
  reading.mockReset();
  await prisma().application.create({
    data: { id: "app-1", title: "Designer · Ledgerly", company: "Ledgerly", role: "Designer", location: "Amsterdam", language: "English", postingText: "Ledgerly is hiring a Designer in Amsterdam." },
  });
  provider.current = new MockProvider({ reply: (call) => (call.json?.name === "tailored_resume" ? RESUME : LETTER) });
});
afterAll(() => prisma().$disconnect());

describe("writeApplicationJob (E31-4)", () => {
  it("writes the resume, then the letter, into the Draft through five steps, and says so when it's done", async () => {
    const steps: string[] = [];
    await writeApplicationJob.run({ applicationId: "app-1", write: "both" }, context(steps));
    expect(steps).toEqual([...WRITE_APPLICATION_STEPS]);
    const documents = await prisma().document.findMany({ where: { applicationId: "app-1" }, include: { versions: true } });
    expect(documents.map((document) => [document.kind, document.writtenWith, document.versions.map((version) => version.cause)]).sort()).toEqual([
      ["COVER_LETTER", "write-cover-letter@9", ["WRITTEN"]],
      ["RESUME", "tailor-resume@12", ["WRITTEN"]],
    ]);
    const letter = documents.find((document) => document.kind === "COVER_LETTER")!;
    expect((letter.units as { id: string }[]).map((unit) => unit.id)).toEqual(["sender", "date", "recipient", "greeting", "paragraph:1", "sign-off", "signature"]);
    // The opening message, with what the guard found and the note taken into account.
    const [message] = await prisma().chatMessage.findMany({ where: { applicationId: "app-1" } });
    expect(message.text).toMatch(/^Here's what I tailored for Ledgerly:/);
    expect(message.text).toContain("Took your note into account: “Relocating in January.”");
    expect(emit).toHaveBeenCalledWith("documents.written", { applicationId: "app-1", title: "Designer", company: "Ledgerly", resume: true, letter: true });
  });

  it("writes only the one asked for, skipping its step", async () => {
    const steps: string[] = [];
    await writeApplicationJob.run({ applicationId: "app-1", write: "letter" }, context(steps));
    expect(steps).toEqual([WRITE_APPLICATION_STEPS[0], WRITE_APPLICATION_STEPS[1], WRITE_APPLICATION_STEPS[3], WRITE_APPLICATION_STEPS[4]]);
    expect(await prisma().document.findMany({ where: { applicationId: "app-1" }, select: { kind: true } })).toEqual([{ kind: "COVER_LETTER" }]);
    expect(emit).toHaveBeenCalledWith("documents.written", expect.objectContaining({ resume: false, letter: true }));
  });

  it("keeps the resume when the letter fails, and a retry writes only the letter", async () => {
    let failing = true;
    provider.current = new MockProvider({
      reply: (call) => {
        if (call.json?.name === "tailored_resume") return RESUME;
        if (failing) throw new Error("The model took too long to answer.");
        return LETTER;
      },
    });
    await expect(writeApplicationJob.run({ applicationId: "app-1", write: "both" }, context())).rejects.toThrow();
    expect(await prisma().document.findMany({ where: { applicationId: "app-1" }, select: { kind: true } })).toEqual([{ kind: "RESUME" }]);
    expect(emit).not.toHaveBeenCalled();

    failing = false;
    const mock = provider.current as MockProvider;
    const before = mock.calls.length;
    await writeApplicationJob.run({ applicationId: "app-1", write: "both" }, context());
    expect(mock.calls.slice(before).map((call) => call.json?.name)).toEqual(["cover_letter"]);
    expect(await prisma().document.count({ where: { applicationId: "app-1" } })).toBe(2);
    expect(emit).toHaveBeenCalledWith("documents.written", expect.objectContaining({ resume: true, letter: true }));
  });
});

describe("writeApplicationJob for a set of documents (the Documents screen)", () => {
  const calls = () => (provider.current as MockProvider).calls;
  const text = (call: (typeof calls extends () => (infer C)[] ? C : never)) => `${call.system}\n${JSON.stringify(call.messages)}`;

  it("writes for the role alone when there is no description: nothing read, nothing matched, nobody to write to", async () => {
    await prisma().application.create({ data: { id: "set-role", documentsOnly: true, title: "Programme officer", role: "Programme officer", language: "English" } });
    await writeApplicationJob.run({ applicationId: "set-role", write: "both" }, context());

    expect(readPosting).not.toHaveBeenCalled();
    const [resume, letter] = calls();
    expect(text(resume)).toContain("not for one posting");
    expect(text(resume)).toContain("The role:");
    expect(text(letter)).toContain("hiring team");
    expect(await prisma().document.count({ where: { applicationId: "set-role" } })).toBe(2);
    // The application's own jobs and prompts are unchanged: a posting is still "the job".
    await writeApplicationJob.run({ applicationId: "app-1", write: "resume" }, context());
    expect(text(calls().at(-1)!)).toContain("The job:");
    expect(text(calls().at(-1)!)).not.toContain("not for one posting");
  });

  it("reads a pasted description first, fills in what the user left empty, and keeps what they typed", async () => {
    vi.mocked(readPosting).mockResolvedValue({
      extracted: { title: "Programme Officer", company: "Zebra Trust", role: "Programme Officer", location: "Kigali", mode: null, salary: null, deadline: "2026-10-05", requirements: [{ text: "Degree in public health", kind: "other", skill: null, years: null, language: null }], asksForReferences: false, language: "French" },
      extractedWith: "extract-posting@test",
      match: { items: [{ requirement: "Degree in public health", result: "gap", skill: null, experienceIds: [], note: null, mustHave: true }] },
      matchedWith: "free-score@test",
    });
    await prisma().application.create({ data: { id: "set-described", documentsOnly: true, title: "Health programme", role: "Health programme officer", language: "", postingText: "Zebra Trust is hiring a programme officer in Kigali." } });
    await writeApplicationJob.run({ applicationId: "set-described", write: "resume" }, context());

    expect(readPosting).toHaveBeenCalledWith({ posting: "Zebra Trust is hiring a programme officer in Kigali.", profileId: undefined }, expect.anything());
    const saved = await prisma().application.findUniqueOrThrow({ where: { id: "set-described" } });
    // What they typed stays; the rest comes from the description.
    expect(saved).toMatchObject({ role: "Health programme officer", company: "Zebra Trust", location: "Kigali", language: "French", extractedWith: "extract-posting@test", documentsOnly: true });
    expect(saved.deadline?.toISOString().slice(0, 10)).toBe("2026-10-05");
    // Written for the posting as read, not for a role alone.
    expect(text(calls().at(-1)!)).toContain("The job:");
    expect(text(calls().at(-1)!)).toContain("Degree in public health");
    expect(text(calls().at(-1)!)).not.toContain("not for one posting");
  });

  it("does not read again on a retry", async () => {
    await prisma().application.create({ data: { id: "set-read", documentsOnly: true, title: "x", role: "x", language: "English", postingText: "A posting.", extracted: { title: null, company: null, role: null, location: null, mode: null, salary: null, deadline: null, requirements: [], asksForReferences: false, language: null } } });
    await writeApplicationJob.run({ applicationId: "set-read", write: "resume" }, context());
    expect(readPosting).not.toHaveBeenCalled();
  });
});
