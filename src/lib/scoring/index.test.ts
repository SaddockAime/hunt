import { beforeEach, describe, expect, it, vi } from "vitest";

import { MockProvider } from "@/lib/ai/providers/mock";
import { demoProfile } from "@/lib/demo-profile";
import { DEFAULT_WORKPLACE } from "@/lib/profile-workplace";

import { BASIC_SCORER_VERSION } from "./basic";
import { loadPostingScorer } from "./index";

const state = vi.hoisted(() => ({ aiReady: true, provider: null as unknown }));

vi.mock("@/lib/ai/config", () => ({ isAiConfigured: async () => state.aiReady }));
vi.mock("@/lib/ai", () => ({ getAiProvider: async () => state.provider }));
vi.mock("@/lib/ai/task-options", () => ({ loadTaskOptions: async () => ({ creativity: "BALANCED", strict: true, language: null }) }));
vi.mock("./profile", () => ({ loadScoringProfile: vi.fn() }));

const profile = { data: demoProfile(), levels: { from: "senior" as const, to: "lead" as const }, workplace: DEFAULT_WORKPLACE };
const posting = { title: "Designer", company: "Ledgerly", place: "Amsterdam", remote: false, salary: "", description: "- You know Figma." };
const signal = new AbortController().signal;

beforeEach(() => {
  state.aiReady = true;
  state.provider = null;
});

describe("loadPostingScorer (E25)", () => {
  it("scores with the person's AI model, keeping its prompt version", async () => {
    const provider = new MockProvider({
      reply: () => ({
        requirements: [{ line: 0, kind: "must", covered: false, evidence: "", skill: "" }],
        work: { level: 3, reason: "" },
        extra: { level: 3, reason: "" },
        education: { level: 2, reason: "" },
        seniority: { fit: "fits", reason: "" },
        location: { fit: "fits", reason: "" },
        thin: false,
      }),
    });
    state.provider = provider;
    const score = await loadPostingScorer();
    const { data, scoredWith } = await score(posting, profile, signal);
    expect(scoredWith).toBe("score-posting@3");
    // The missing must-have costs its 35 points; the cap of 69 doesn't come into it.
    expect(data.score).toBe(65);
    expect(data.breakdown?.cap).toBeNull();
    expect(data.redFlags).toEqual(["Missing: You know Figma."]);
    expect(provider.calls[0].messages[0].content).toContain("0: You know Figma.");
  });

  it("uses the free basic match while no AI provider is set up", async () => {
    state.aiReady = false;
    const score = await loadPostingScorer();
    const { data, scoredWith } = await score(posting, profile, signal);
    expect(scoredWith).toBe(BASIC_SCORER_VERSION);
    expect(data.score).toBeGreaterThan(0);
    expect(data.breakdown?.requirements.map((requirement) => requirement.text)).toEqual(["You know Figma."]);
  });
});
