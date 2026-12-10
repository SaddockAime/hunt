import { describe, expect, it, vi } from "vitest";

import { BASIC_IMPORT_VERSION } from "@/lib/profile-import-basic";

import { importProfileJob } from "./import-profile";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/prisma", () => ({ prisma: {} }));
vi.mock("@/lib/ai/config", () => ({ isAiConfigured: vi.fn(async () => false) }));
vi.mock("@/lib/ai", () => ({ getAiProvider: vi.fn(() => Promise.reject(new Error("no AI here"))) }));
vi.mock("./runner", () => ({ defineJob: (definition: unknown) => definition, cancelJob: vi.fn() }));

describe("importProfileJob without AI (hunt, #25)", () => {
  it("reads the resume by rules, and asks no AI", async () => {
    const step = vi.fn(async () => {});
    const result = await importProfileJob.run({ resume: "Aline Uwase\naline@example.com\n\nSkills\nReact, Go" }, { step, signal: new AbortController().signal } as never);
    expect(result.readWith).toBe(BASIC_IMPORT_VERSION);
    expect(result.profile.basics).toMatchObject({ name: "Aline Uwase", email: "aline@example.com" });
    expect(result.profile.skills.map((skill) => skill.name)).toEqual(["React", "Go"]);
    expect(step).toHaveBeenCalledTimes(2);
  });
});
