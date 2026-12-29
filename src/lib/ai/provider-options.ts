import { AiProvider } from "@/generated/prisma/enums";

/** The provider cards in Settings → AI key (SET-1). */
export const PROVIDER_OPTIONS: readonly {
  value: AiProvider;
  name: string;
  /** Who receives the data, for the privacy notes; null when it's whoever runs the address. */
  vendor: string | null;
  description: string;
  tag: string;
  /** Filled in when the card is picked; empty means "type your server's address". */
  defaultUrl: string;
  urlPlaceholder: string;
  /** Shown under the address. */
  urlHint?: string;
  defaultModel: string;
  apiKey: { label: string; hint?: string };
}[] = [
  {
    value: AiProvider.OPENAI,
    name: "OpenAI-compatible",
    vendor: null,
    description: "OpenAI, Gemini, Groq, OpenRouter, or any other service that works like OpenAI's: its address and your key.",
    tag: "Bring your own endpoint",
    defaultUrl: "",
    urlPlaceholder: "https://api.openai.com/v1",
    defaultModel: "",
    apiKey: { label: "API key" },
  },
  {
    value: AiProvider.ANTHROPIC,
    name: "Anthropic",
    vendor: "Anthropic",
    description: "Claude models through your own API key.",
    tag: "Hosted · pay per use",
    defaultUrl: "https://api.anthropic.com",
    urlPlaceholder: "https://api.anthropic.com",
    defaultModel: "claude-sonnet-5-5",
    apiKey: { label: "API key" },
  },
  {
    value: AiProvider.MISTRAL,
    name: "Mistral",
    vendor: "Mistral",
    description: "Mistral's models through your own API key.",
    tag: "Hosted · pay per use",
    defaultUrl: "https://api.mistral.ai/v1",
    urlPlaceholder: "https://api.mistral.ai/v1",
    defaultModel: "mistral-small-2603",
    apiKey: { label: "API key" },
  },
];

export function providerOption(provider: AiProvider) {
  return PROVIDER_OPTIONS.find((option) => option.value === provider)!;
}

/** What one AI request may take, in seconds, unless Settings says otherwise. */
export const DEFAULT_TIMEOUT_SECONDS = 120;

/** The timeout Settings → AI key takes (public issue 118): from 5 seconds to an hour. */
export const AI_TIMEOUT_LIMITS = { min: 5, max: 3_600 } as const;

/** Where each provider is reached unless the address says otherwise; an empty address means this. */
export const DEFAULT_ADDRESS: Record<AiProvider, string> = {
  [AiProvider.OPENAI]: "https://api.openai.com/v1",
  [AiProvider.ANTHROPIC]: "https://api.anthropic.com",
  [AiProvider.MISTRAL]: "https://api.mistral.ai/v1",
};

/**
 * Whether two addresses of a provider are the same server (scheme, host and
 * port), so a key for one may go to the other: another path is the same
 * server, another host isn't. Empty means the provider's default address.
 * The settings screen asks this too, to warn before a change removes the key.
 */
export function sameServer(provider: AiProvider, a: string | null | undefined, b: string | null | undefined): boolean {
  const origin = (address: string | null | undefined) => {
    const url = address?.trim() || DEFAULT_ADDRESS[provider];
    return URL.canParse(url) ? new URL(url).origin : null;
  };
  const left = origin(a);
  return left !== null && left === origin(b);
}

/** What people see when a saved key can't be decrypted, e.g. after DOSSIER_SECRET changed. */
export const API_KEY_UNREADABLE = "Your saved API key can't be read, probably since DOSSIER_SECRET changed. Please enter it again.";

/** What Settings may know about the API key: never the key itself. */
export type KeyState = "none" | "set" | "unreadable";

/** What the AI provider section starts from. */
export type AiSettingsView = {
  provider: AiProvider;
  baseUrl: string;
  model: string;
  keyState: KeyState;
  /** The saved key's last four characters (ST4), or null. */
  keyEnding: string | null;
  /** The last connection test of what's chosen (E34-1), or null. */
  test: { at: string; ok: boolean; seconds: number | null; error: string | null; kind: string | null } | null;
  /** Saved in Settings, or null for the default. */
  timeoutSeconds: number | null;
};
