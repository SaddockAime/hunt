import { describe, expect, it } from "vitest";

import { AiProvider } from "@/generated/prisma/enums";

import { AI_CHOICES, AI_PRIORITIES, choiceForKey, choiceOf, pickModel } from "./ai-choices";

describe("the setup guide's AI choices (E21-2)", () => {
  it("offer one or two choices for each priority; free online plans only with their warning (hunt)", () => {
    for (const { value } of AI_PRIORITIES) {
      const choices = AI_CHOICES.filter((choice) => choice.priority === value);
      expect(choices.length, value).toBeGreaterThanOrEqual(1);
      expect(choices.length, value).toBeLessThanOrEqual(2);
    }
    for (const choice of AI_CHOICES) {
      const local = choice.provider === AiProvider.LOCAL || choice.provider === AiProvider.LMSTUDIO;
      expect(choice.cost.startsWith("Free"), choice.id).toBe(local);
      expect(choice.key === null, choice.id).toBe(local);
      expect(Boolean(choice.needs), choice.id).toBe(local);
      // A free online plan says what it may do with what's sent; nothing else needs to.
      expect(Boolean(choice.warning), choice.id).toBe(choice.priority === "free");
      if (choice.priority === "free") expect(choice.cost, choice.id).toMatch(/^No charge/);
    }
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
    for (const choice of AI_CHOICES) {
      if (choice.key?.startsWith) expect(choiceForKey(`${choice.key.startsWith}xyz`), choice.id).toBe(choice.id === "gemini" ? "gemini-free" : choice.id);
    }
  });

  it("link only to https pages, and say what each costs and where the data goes", () => {
    for (const choice of AI_CHOICES) {
      expect(choice.steps.length, choice.id).toBeGreaterThan(1);
      expect(choice.help).toMatch(/^https:\/\//);
      for (const step of choice.steps) if (step.link) expect(step.link.href, choice.id).toMatch(/^https:\/\//);
      expect(choice.data).not.toBe("");
      if (choice.key) expect(choice.baseUrl, choice.id).toMatch(/^https:\/\//);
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

  it("know a saved provider again by its address", () => {
    expect(choiceOf(AiProvider.OPENAI, "https://openrouter.ai/api/v1")).toBe("openrouter");
    expect(choiceOf(AiProvider.OPENAI, "https://generativelanguage.googleapis.com/v1beta/openai")).toBe("gemini");
    expect(choiceOf(AiProvider.OPENAI, "https://api.openai.com/v1")).toBe("openai");
    expect(choiceOf(AiProvider.OPENAI, "http://my-server:8000/v1")).toBeNull();
    expect(choiceOf(AiProvider.LMSTUDIO, "http://localhost:1234")).toBe("lmstudio");
  });
});
