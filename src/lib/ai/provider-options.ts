import { AiProvider } from "@/generated/prisma/enums";

/** The provider cards in Settings → AI provider (SET-1), as in the prototype's `PROVIDERS`. */
export const PROVIDER_OPTIONS: readonly {
  value: AiProvider;
  name: string;
  /** Who receives the data, for the privacy notes; null when it's whoever runs the server. */
  vendor: string | null;
  description: string;
  tag: string;
  /** Runs on the user's own hardware: no notes about data leaving, and one AI job at a time. */
  local: boolean;
  /** Filled in when the card is picked; empty means "type your server's address". */
  defaultUrl: string;
  urlPlaceholder: string;
  /** Shown under the address. */
  urlHint?: string;
  defaultModel: string;
  /** The key field, if the card has one; `hint` says when it's needed. */
  apiKey: { label: string; hint?: string } | null;
}[] = [
  {
    value: AiProvider.LOCAL,
    name: "Local model",
    vendor: null,
    description: "Runs on your own hardware through Ollama or llama.cpp.",
    tag: "Private · free · slower",
    local: true,
    defaultUrl: "http://localhost:11434",
    urlPlaceholder: "http://localhost:11434",
    urlHint:
      "hunt in Docker? There, localhost is hunt's own container: use http://host.docker.internal:11434 for Ollama on this computer, or http://ollama:11434 for the Compose service.",
    defaultModel: "",
    apiKey: null,
  },
  {
    value: AiProvider.LMSTUDIO,
    name: "LM Studio",
    vendor: null,
    description: "Models you run in LM Studio, on this computer or your network.",
    tag: "Private · free · your hardware",
    local: true,
    // Dossier runs in Docker, where localhost is its own container.
    defaultUrl: "http://host.docker.internal:1234",
    urlPlaceholder: "http://host.docker.internal:1234",
    urlHint:
      "That's LM Studio on the computer hunt's Docker runs on; without Docker, use http://localhost:1234. Can't connect? Start the server in LM Studio's Developer tab, and turn on Serve on Local Network there.",
    defaultModel: "",
    apiKey: { label: "API token", hint: "Only needed if you've turned on authentication in LM Studio's server settings." },
  },
  {
    value: AiProvider.OPENAI,
    name: "OpenAI-compatible",
    vendor: null,
    description: "OpenAI, Gemini, Groq, OpenRouter, or any other service that works like OpenAI's: its address and your key.",
    tag: "Bring your own endpoint",
    local: false,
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
    local: false,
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
    local: false,
    defaultUrl: "https://api.mistral.ai/v1",
    urlPlaceholder: "https://api.mistral.ai/v1",
    defaultModel: "mistral-small-2603",
    apiKey: { label: "API key" },
  },
];

export function providerOption(provider: AiProvider) {
  return PROVIDER_OPTIONS.find((option) => option.value === provider)!;
}

/** What one AI request may take, in seconds, unless Settings or DOSSIER_AI_TIMEOUT_SECONDS says otherwise. */
export const DEFAULT_TIMEOUT_SECONDS = {
  // Generous: a local model on a laptop can take minutes for a cover letter, and loading one a while too.
  local: 300,
  hosted: 120,
} as const;

/** The timeout Settings → AI provider takes (public issue 118): from 5 seconds to an hour. */
export const AI_TIMEOUT_LIMITS = { min: 5, max: 3_600 } as const;

/** The provider's own timeout, in seconds. */
export const defaultTimeoutSeconds = (provider: AiProvider): number =>
  providerOption(provider).local ? DEFAULT_TIMEOUT_SECONDS.local : DEFAULT_TIMEOUT_SECONDS.hosted;

/** Where each provider is reached unless the address says otherwise; an empty address means this. */
export const DEFAULT_ADDRESS: Record<AiProvider, string> = {
  [AiProvider.LOCAL]: "http://localhost:11434",
  [AiProvider.OPENAI]: "https://api.openai.com/v1",
  [AiProvider.ANTHROPIC]: "https://api.anthropic.com",
  [AiProvider.MISTRAL]: "https://api.mistral.ai/v1",
  [AiProvider.LMSTUDIO]: "http://host.docker.internal:1234",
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
export type KeyState = "none" | "set" | "unreadable" | "env";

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
  /** Saved in Settings; null for DOSSIER_AI_TIMEOUT_SECONDS's, or the provider's own. */
  timeoutSeconds: number | null;
  /** DOSSIER_AI_TIMEOUT_SECONDS, if it's set. */
  envTimeoutSeconds: number | null;
};
