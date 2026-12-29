import "server-only";

import { AiProvider } from "@/generated/prisma/enums";
import { currentUserId } from "@/lib/current-user";
import { isPrivateAddress } from "@/lib/private-host";
import { loadSettings } from "@/lib/settings-data";

import { API_KEY_UNREADABLE, ApiKeyUnreadable, apiKeyState, decryptApiKey } from "./api-key";
import { DEFAULT_ADDRESS, DEFAULT_TIMEOUT_SECONDS, providerOption, sameServer, type AiSettingsView, type KeyState } from "./provider-options";

// Which provider to use and how to reach it (E6-1): what the user saved in
// Settings, with their own key.

export type AiConfig = {
  provider: AiProvider;
  baseUrl: string;
  model: string | null;
  apiKey: string | null;
  /** Why the saved key can't be used, e.g. DOSSIER_SECRET changed. */
  apiKeyProblem: string | null;
  timeoutMs: number;
};

const PROVIDER_DEFAULTS: Record<AiProvider, { baseUrl: string; model: string | null }> = {
  [AiProvider.OPENAI]: { baseUrl: DEFAULT_ADDRESS[AiProvider.OPENAI], model: null },
  [AiProvider.ANTHROPIC]: { baseUrl: DEFAULT_ADDRESS[AiProvider.ANTHROPIC], model: "claude-sonnet-5-5" },
  [AiProvider.MISTRAL]: { baseUrl: DEFAULT_ADDRESS[AiProvider.MISTRAL], model: "mistral-small-2603" },
};

type SavedSettings = {
  provider: AiProvider | null;
  baseUrl: string | null;
  model: string | null;
  apiKeyEnc: string | null;
  /** Missing in tests that predate it. */
  aiTimeoutSeconds?: number | null;
  /** The last connection test; missing in tests that predate it. */
  aiTest?: { provider: string; baseUrl: string; model: string; ok: boolean; kind?: string | null } | null;
};

export function resolveAiConfig(saved: SavedSettings, userId: string, secret?: string): AiConfig {
  const provider = saved.provider ?? AiProvider.OPENAI;
  const defaults = PROVIDER_DEFAULTS[provider];

  let apiKey: string | null = null;
  let apiKeyProblem: string | null = null;
  if (saved.provider && saved.apiKeyEnc) {
    try {
      apiKey = decryptApiKey(userId, saved.apiKeyEnc, secret);
    } catch (error) {
      if (!(error instanceof ApiKeyUnreadable)) throw error;
      apiKeyProblem = API_KEY_UNREADABLE;
    }
  }

  return {
    provider,
    baseUrl: saved.baseUrl || defaults.baseUrl,
    model: saved.model || defaults.model,
    apiKey,
    apiKeyProblem,
    timeoutMs: (saved.aiTimeoutSeconds ?? DEFAULT_TIMEOUT_SECONDS) * 1000,
  };
}

export { sameServer };

/** The AI configuration in effect right now. */
export async function loadAiConfig(): Promise<AiConfig> {
  return resolveAiConfig(await loadSettings(), await currentUserId());
}

/**
 * The AI settings as the settings screen shows them: what's in effect, and
 * never the key.
 */
export async function loadAiSettingsView(): Promise<AiSettingsView> {
  const [saved, userId] = await Promise.all([loadSettings(), currentUserId()]);
  const config = resolveAiConfig(saved, userId);
  const model = config.model ?? "";
  const test = saved.aiTest;
  return {
    provider: config.provider,
    baseUrl: config.baseUrl,
    model,
    keyState: keyStateOf(userId, saved),
    keyEnding: keyEnding(userId, saved),
    // The last connection test, if it tested what's chosen now (E34-1).
    test: test && test.provider === config.provider && test.baseUrl === config.baseUrl && test.model === model ? { at: test.at, ok: test.ok, seconds: test.seconds, error: test.error, kind: test.kind ?? null } : null,
    timeoutSeconds: saved.aiTimeoutSeconds,
  };
}

/**
 * A saved key's last four characters (ST4), decrypted here so the key
 * itself never leaves the server; null when none is saved, it can't be
 * read, or it's too short to show any of.
 */
export function keyEnding(userId: string, saved: { provider: AiProvider | null; apiKeyEnc: string | null }): string | null {
  if (!saved.provider || !saved.apiKeyEnc) return null;
  try {
    const key = decryptApiKey(userId, saved.apiKeyEnc);
    return key.length >= 12 ? key.slice(-4) : null;
  } catch {
    return null;
  }
}

/** Whether a key is saved for the provider, and can be read. */
export function keyStateOf(userId: string, saved: { provider: AiProvider | null; apiKeyEnc: string | null }): KeyState {
  return saved.provider && saved.apiKeyEnc ? apiKeyState(userId, saved.apiKeyEnc) : "none";
}

/**
 * Whether a provider can't be used without a key: Anthropic and Mistral
 * always, an OpenAI-compatible server unless its address is this computer or
 * the local network.
 */
export function needsApiKey(provider: AiProvider, baseUrl: string): boolean {
  if (provider === AiProvider.ANTHROPIC || provider === AiProvider.MISTRAL) return true;
  return provider === AiProvider.OPENAI && !isPrivateAddress(baseUrl);
}

/** Whether AI can be called, and if not, why, in words that say what to do. */
export type AiReadiness =
  | { state: "ready" }
  | { state: "no-provider" | "no-model" | "no-key" | "key-unreadable" | "key-rejected"; message: string };

/**
 * The one answer to "is AI ready?": a provider is chosen, it has its model, a
 * key where it needs one, and the key was not refused when last tried. Every
 * screen asks this, so none says "ready" while another says the key is missing.
 */
function aiReadinessOf(saved: SavedSettings, config: AiConfig): AiReadiness {
  if (!saved.provider) return { state: "no-provider", message: "Add your AI key in Settings → AI key." };
  const name = providerOption(config.provider).name;
  if (config.apiKeyProblem && providerOption(config.provider).apiKey) return { state: "key-unreadable", message: API_KEY_UNREADABLE };
  if (!config.model) return { state: "no-model", message: "Pick a model in Settings → AI key." };
  if (needsApiKey(config.provider, config.baseUrl) && !config.apiKey) return { state: "no-key", message: `Add your ${name} API key in Settings → AI key.` };
  const test = saved.aiTest;
  const refused = test && !test.ok && test.kind === "auth" && test.provider === config.provider && test.baseUrl === config.baseUrl && test.model === config.model;
  if (refused) return { state: "key-rejected", message: `${name} didn't accept the API key the last time it was tried. Replace it in Settings → AI key.` };
  return { state: "ready" };
}

export async function aiReadiness(): Promise<AiReadiness> {
  const saved = await loadSettings();
  return aiReadinessOf(saved, resolveAiConfig(saved, await currentUserId()));
}

/** Whether an AI provider has been chosen. */
export async function isAiConfigured(): Promise<boolean> {
  return Boolean((await loadSettings()).provider);
}

/** Whether the AI model can be called: see aiReadiness(). */
export async function isAiUsable(): Promise<boolean> {
  return (await aiReadiness()).state === "ready";
}
