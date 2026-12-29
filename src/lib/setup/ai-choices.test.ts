import { describe, expect, it } from "vitest";

import { AI_CHOICES, aiChoice, choiceForKey, pickModel } from "./ai-choices";

describe("the setup guide's AI choices (E21-2)", () => {
  it("warns about every free plan, and no paid one (hunt)", () => {
    for (const choice of AI_CHOICES) {
      const free = choice.cost.startsWith("No charge");
      expect(Boolean(choice.warning), choice.id).toBe(free);
    }
    expect(AI_CHOICES.filter((choice) => choice.warning).map((choice) => choice.id)).toEqual(["gemini-free", "groq"]);
  });

  it("know whose a pasted key is by how it starts (hunt)", () => {
    expect(choiceForKey("sk-ant-api03-abc")).toBe("anthropic");
    expect(choiceForKey("  sk-or-v1-abc ")).toBe("openrouter");
    expect(choiceForKey("gsk_abc")).toBe("groq");
    expect(choiceForKey("AIzaSyAbc")).toBe("gemini-free");
    expect(choiceForKey("sk-proj-abc")).toBe("openai");
    expect(choiceForKey("sk-abc")).toBe("openai");
    expect(choiceForKey("Ab12Cd34Ef56Gh78Ij90Kl12Mn34Op56")).toBeNull();
    expect(choiceForKey("")).toBeNull();
  });

  it("link only to https pages, and say what each costs and where the data goes", () => {
    for (const choice of AI_CHOICES) {
      expect(choice.steps.length, choice.id).toBeGreaterThan(1);
      expect(choice.help).toMatch(/^https:\/\//);
      for (const step of choice.steps) if (step.link) expect(step.link.href, choice.id).toMatch(/^https:\/\//);
      expect(choice.data).not.toBe("");
      expect(choice.baseUrl, choice.id).toMatch(/^https:\/\//);
      expect(aiChoice(choice.id)).toBe(choice);
    }
  });

  it("pick the first model the account has, as Gemini lists it too, or the first wanted when nothing is listed", () => {
    expect(pickModel(["a", "b"], ["b", "c"])).toBe("b");
    expect(pickModel(["gemini-x"], ["models/gemini-x"])).toBe("gemini-x");
    expect(pickModel(["a"], [])).toBe("a");
    expect(pickModel(["a"], ["c"])).toBeNull();
    // hunt: with anyModel, the first chat model listed when none of the wanted ones is.
    expect(pickModel(["a"], ["whisper-large-v3", "llama-guard-4", "models/text-embedding-004", "llama-9-chat"], true)).toBe("llama-9-chat");
    expect(pickModel(["a"], ["models/gemini-9-flash"], true)).toBe("gemini-9-flash");
    expect(pickModel(["a"], ["whisper-large-v3"], true)).toBeNull();
    expect(pickModel(["a", "b"], ["b", "c"], true)).toBe("b");
  });
});
