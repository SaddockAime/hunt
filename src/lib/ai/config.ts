import "server-only";

import { AiProvider } from "@/generated/prisma/enums";
import { env, type Env } from "@/lib/env";
import { isPrivateAddress } from "@/lib/private-host";
import { loadSettings } from "@/lib/settings-data";

import { API_KEY_UNREADABLE, ApiKeyUnreadable, apiKeyState, decryptApiKey } from "./api-key";
import { DEFAULT_ADDRESS, DEFAULT_TIMEOUT_SECONDS, providerOption, sameServer, type AiSettingsView, type KeyState } from "./provider-options";

// Which provider to use and how to reach it (E6-1): what's saved in Settings,
// or else the DOSSIER_AI_* variables, or else the defaults below.

export type AiConfig = {
  provider: AiProvider;
  baseUrl: string;
  model: string | null;
  apiKey: string | null;
  /** Why the saved key can't be used, e.g. DOSSIER_SECRET changed. */
  apiKeyProblem: string | null;
  timeoutMs: number;
};

const PROVIDER_DEFAULTS: Record<AiProvider, { baseUrl: string; model: string | null; timeoutSeconds: number }> = {
  [AiProvider.LOCAL]: { baseUrl: DEFAULT_ADDRESS[AiProvider.LOCAL], model: null, timeoutSeconds: DEFAULT_TIMEOUT_SECONDS.local },
  [AiProvider.OPENAI]: { baseUrl: DEFAULT_ADDRESS[AiProvider.OPENAI], model: null, timeoutSeconds: DEFAULT_TIMEOUT_SECONDS.hosted },
  [AiProvider.ANTHROPIC]: { baseUrl: DEFAULT_ADDRESS[AiProvider.ANTHROPIC], model: "claude-sonnet-5-5", timeoutSeconds: DEFAULT_TIMEOUT_SECONDS.hosted },
  [AiProvider.MISTRAL]: { baseUrl: DEFAULT_ADDRESS[AiProvider.MISTRAL], model: "mistral-small-2603", timeoutSeconds: DEFAULT_TIMEOUT_SECONDS.hosted },
  [AiProvider.LMSTUDIO]: { baseUrl: DEFAULT_ADDRESS[AiProvider.LMSTUDIO], model: null, timeoutSeconds: DEFAULT_TIMEOUT_SECONDS.local },
};

const FROM_ENV: Record<NonNullable<Env["DOSSIER_AI_PROVIDER"]>, AiProvider> = {
  local: AiProvider.LOCAL,
  openai: AiProvider.OPENAI,
  anthropic: AiProvider.ANTHROPIC,
  mistral: AiProvider.MISTRAL,
  lmstudio: AiProvider.LMSTUDIO,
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

type AiEnv = Pick<
  Env,
  "DOSSIER_AI_PROVIDER" | "DOSSIER_AI_URL" | "DOSSIER_AI_MODEL" | "DOSSIER_AI_KEY" | "DOSSIER_AI_TIMEOUT_SECONDS"
>;

/**
 * Settings win once a provider is saved there; until then the environment
 * decides. The two are never mixed, except that an env key still serves a
 * saved provider of the same kind, on the same server, that has no key of
 * its own. A timeout saved in Settings counts for any provider, before
 * DOSSIER_AI_TIMEOUT_SECONDS.
 */
export function resolveAiConfig(saved: SavedSettings | null, source: AiEnv, secret?: string): AiConfig {
  const envProvider = source.DOSSIER_AI_PROVIDER ? FROM_ENV[source.DOSSIER_AI_PROVIDER] : null;
  const useSaved = Boolean(saved?.provider);
  const provider = (useSaved ? saved!.provider : envProvider) ?? AiProvider.LOCAL;
  const defaults = PROVIDER_DEFAULTS[provider];

  let apiKey: string | null = null;
  let apiKeyProblem: string | null = null;
  if (useSaved && saved!.apiKeyEnc) {
    try {
      apiKey = decryptApiKey(saved!.apiKeyEnc, secret);
    } catch (error) {
      if (!(error instanceof ApiKeyUnreadable)) throw error;
      apiKeyProblem = API_KEY_UNREADABLE;
    }
  } else if (!useSaved || (envProvider === provider && sameServer(provider, saved!.baseUrl, source.DOSSIER_AI_URL))) {
    apiKey = source.DOSSIER_AI_KEY ?? null;
  }

  return {
    provider,
    baseUrl: (useSaved ? saved!.baseUrl : source.DOSSIER_AI_URL) || defaults.baseUrl,
    model: (useSaved ? saved!.model : source.DOSSIER_AI_MODEL) || defaults.model,
    apiKey,
    apiKeyProblem,
    // Settings → AI provider's timeout, whichever provider (public issue 118).
    timeoutMs: (saved?.aiTimeoutSeconds ?? source.DOSSIER_AI_TIMEOUT_SECONDS ?? defaults.timeoutSeconds) * 1000,
  };
}

export { sameServer };

/** The AI configuration in effect right now. */
export async function loadAiConfig(): Promise<AiConfig> {
  return resolveAiConfig(await loadSettings(), env);
}

/**
 * The AI settings as the settings screen shows them: what's in effect,
 * whether it comes from Settings or DOSSIER_AI_*, and never the key.
 */
export async function loadAiSettingsView(): Promise<AiSettingsView> {
  const saved = await loadSettings();
  const config = resolveAiConfig(saved, env);
  const model = config.model ?? "";
  const test = saved.aiTest;
  return {
    provider: config.provider,
    baseUrl: config.baseUrl,
    model,
    keyState: keyStateOf(saved, config),
    keyEnding: keyEnding(saved),
    // The last connection test, if it tested what's chosen now (E34-1).
    test: test && test.provider === config.provider && test.baseUrl === config.baseUrl && test.model === model ? { at: test.at, ok: test.ok, seconds: test.seconds, error: test.error, kind: test.kind ?? null } : null,
    timeoutSeconds: saved.aiTimeoutSeconds,
    envTimeoutSeconds: env.DOSSIER_AI_TIMEOUT_SECONDS ?? null,
  };
}

/**
 * A saved key's last four characters (ST4), decrypted here so the key
 * itself never leaves the server; null when none is saved, it can't be
 * read, or it's too short to show any of.
 */
export function keyEnding(saved: { provider: AiProvider | null; apiKeyEnc: string | null }): string | null {
  if (!saved.provider || !saved.apiKeyEnc) return null;
  try {
    const key = decryptApiKey(saved.apiKeyEnc);
    return key.length >= 12 ? key.slice(-4) : null;
  } catch {
    return null;
  }
}

/** Whether a key is in play for the provider in effect, and where it comes from. */
export function keyStateOf(saved: { provider: AiProvider | null; apiKeyEnc: string | null } | null, config: AiConfig): KeyState {
  if (saved?.provider && saved.apiKeyEnc) return apiKeyState(saved.apiKeyEnc);
  return config.apiKey ? "env" : "none";
}

/**
 * Whether a provider can't be used without a key: Anthropic and Mistral
 * always, an OpenAI-compatible server unless its address is this computer or
 * the local network. Ollama and LM Studio may or may not want one.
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
 * The one answer to "is AI ready?" (hunt): a provider is chosen, it has its
 * model, a key where it needs one, and the key was not refused when last
 * tried. The settings overview, Scoring, the welcome page and the buttons
 * that hand work to Claude chat all ask this, so no screen says "ready" while
 * another says the key is missing.
 */
export function aiReadinessOf(saved: SavedSettings | null, config: AiConfig, source: AiEnv): AiReadiness {
  if (!saved?.provider && !source.DOSSIER_AI_PROVIDER) {
    return { state: "no-provider", message: "Choose an AI provider in Settings → AI provider." };
  }
  const name = providerOption(config.provider).name;
  const needsKey = needsApiKey(config.provider, config.baseUrl);
  if (config.apiKeyProblem && providerOption(config.provider).apiKey) return { state: "key-unreadable", message: API_KEY_UNREADABLE };
  if (!config.model) return { state: "no-model", message: "Pick a model in Settings → AI provider." };
  if (needsKey && !config.apiKey) return { state: "no-key", message: `Add your ${name} API key in Settings → AI provider.` };
  const test = saved?.aiTest;
  const refused = test && !test.ok && test.kind === "auth" && test.provider === config.provider && test.baseUrl === config.baseUrl && test.model === config.model;
  if (refused) return { state: "key-rejected", message: `${name} didn't accept the API key the last time it was tried. Replace it in Settings → AI provider.` };
  return { state: "ready" };
}

export async function aiReadiness(): Promise<AiReadiness> {
  const saved = await loadSettings();
  return aiReadinessOf(saved, resolveAiConfig(saved, env), env);
}

/** Whether an AI provider has been chosen, in Settings or with DOSSIER_AI_PROVIDER. */
export async function isAiConfigured(): Promise<boolean> {
  if (env.DOSSIER_AI_PROVIDER) return true;
  return Boolean((await loadSettings()).provider);
}

/**
 * Whether Dossier's own AI model can be called: see aiReadiness(). Without
 * it, and with the Claude connector on, the AI buttons hand the work to
 * Claude chat (src/lib/connector/handoff.ts, #221).
 */
export async function isAiUsable(): Promise<boolean> {
  return (await aiReadiness()).state === "ready";
}
