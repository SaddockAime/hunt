import { AiProvider } from "@/generated/prisma/enums";

import { WIKI, type Instruction } from "./instructions";

// The AI companies a pasted key can be for (choiceForKey), each with what it
// costs, where the data goes and the steps to a key. The free plans are what
// most job seekers can use, and each says plainly, before the key is checked,
// what may be done with what's sent (`warning`). Other companies and servers
// are set up in Settings → AI key.

export type AiChoiceId = "gemini-free" | "groq" | "openai" | "anthropic" | "openrouter";

export type AiChoice = {
  id: AiChoiceId;
  name: string;
  /** Who's behind it, or what it is, in a few words. */
  about: string;
  provider: AiProvider;
  baseUrl: string;
  /** Models in the order hunt would pick them; the first one the account has is used. */
  models: readonly string[];
  cost: string;
  data: string;
  steps: readonly Instruction[];
  key: { label: string };
  help: string;
  /**
   * hunt: what a free tier may do with what's sent, shown before the key is
   * checked. Only free plans have one.
   */
  warning?: string;
  /** hunt: when none of `models` is offered, use the first chat model the account has (for providers whose model names change often). */
  anyModel?: boolean;
};

const OPENROUTER_KEYS = "https://openrouter.ai/keys";

export const AI_CHOICES: readonly AiChoice[] = [
  {
    id: "gemini-free",
    name: "Gemini (free)",
    about: "Google's AI on its free plan, through Google AI Studio. No card needed.",
    provider: AiProvider.OPENAI,
    baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai",
    models: ["gemini-3.5-flash-lite", "gemini-3.8-flash"],
    anyModel: true,
    cost: "No charge, within the free plan's daily limits, which are plenty for one person's job search.",
    data: "Your profile without your contact details, and the postings you add, go to Google.",
    warning:
      "On the free plan, Google may use what you send to improve its products, and people at Google may read it. hunt leaves out your name, email, phone and address, but your work history, education and skills are sent. If that's not OK, set up billing with Google first, or use a paid key from another company.",
    steps: [
      { text: "Sign in to Google AI Studio with your Google account and accept its terms.", link: { href: "https://aistudio.google.com/", label: "Google AI Studio" } },
      { text: "On the **API keys** page, press **Create API key**. Don't set up billing: that's the paid plan.", link: { href: "https://aistudio.google.com/api-keys", label: "AI Studio's API keys" } },
      { text: "Copy the key, which starts with AIza, and paste it below." },
    ],
    key: { label: "Gemini API key" },
    help: "https://ai.google.dev/gemini-api/terms",
  },
  {
    id: "groq",
    name: "Groq (free)",
    about: "A fast AI service with a free plan for open models. No card needed.",
    provider: AiProvider.OPENAI,
    baseUrl: "https://api.groq.com/openai/v1",
    models: ["llama-3.3-70b-versatile", "openai/gpt-oss-120b", "openai/gpt-oss-20b"],
    anyModel: true,
    cost: "No charge, within the free plan's limits per minute and per day. Writing pauses for a moment when you reach them.",
    data: "Your profile without your contact details, and the postings you add, go to Groq.",
    warning:
      "A free plan's terms can change at any time. Read Groq's privacy policy to see what it keeps and for how long. hunt leaves out your name, email, phone and address, but your work history, education and skills are sent.",
    steps: [
      { text: "Sign up or sign in on GroqCloud.", link: { href: "https://console.groq.com/", label: "GroqCloud" } },
      { text: "Open **API Keys** and press **Create API Key**. Give it a name, such as hunt.", link: { href: "https://console.groq.com/keys", label: "Groq's API keys" } },
      { text: "Copy the key, which starts with gsk_, right away: it's shown only once. Paste it below." },
    ],
    key: { label: "Groq API key" },
    help: "https://groq.com/privacy-policy/",
  },
  {
    id: "openai",
    name: "OpenAI",
    about: "The company behind ChatGPT.",
    provider: AiProvider.OPENAI,
    baseUrl: "https://api.openai.com/v1",
    models: ["gpt-6.1-terra", "gpt-6-luna"],
    cost: "You buy credit first, at least $5, and each resume or letter uses a little of it. A ChatGPT Plus subscription doesn't cover it.",
    data: "Your profile without your contact details, and the postings you add, go to OpenAI. It doesn't train its models on them unless you choose to share them.",
    steps: [
      { text: "Sign up or sign in on OpenAI's developer platform.", link: { href: "https://platform.openai.com/", label: "OpenAI's platform" } },
      { text: "Under **Billing**, add a card and buy at least $5 of credit. Auto-reload is switched on unless you switch it off." },
      {
        text: "Open **API keys** and press **Create new secret key**. For your first key, OpenAI sends a code to your phone by text message or WhatsApp.",
        link: { href: "https://platform.openai.com/api-keys", label: "OpenAI's API keys" },
      },
      { text: "Copy the key right away: it's shown only once. Paste it below." },
    ],
    key: { label: "OpenAI API key" },
    help: `${WIKI}/Choosing-an-AI-provider#openai`,
  },
  {
    id: "anthropic",
    name: "Claude",
    about: "Anthropic's AI.",
    provider: AiProvider.ANTHROPIC,
    baseUrl: "https://api.anthropic.com",
    models: ["claude-sonnet-5-5", "claude-haiku-5-5"],
    cost: "You buy credit first, and each resume or letter uses a little of it. A Claude Pro subscription doesn't cover it.",
    data: "Your profile without your contact details, and the postings you add, go to Anthropic. It doesn't train its models on them by default.",
    steps: [
      { text: "Sign up or sign in on Claude's developer platform.", link: { href: "https://platform.claude.com/", label: "Claude's platform" } },
      { text: "Open **Billing**, press **Buy credits** and choose an amount.", link: { href: "https://platform.claude.com/settings/billing", label: "Billing" } },
      {
        text: "Open **API keys** and press **Create key**. Choose a workspace (the default one is fine) and set it to **Never** expire: that can't be changed later.",
        link: { href: "https://platform.claude.com/settings/keys", label: "Claude's API keys" },
      },
      { text: "Copy the key, which starts with sk-ant-. It's shown only once. Paste it below." },
    ],
    key: { label: "Claude API key" },
    help: `${WIKI}/Choosing-an-AI-provider#anthropic`,
  },
  {
    id: "openrouter",
    name: "OpenRouter",
    about: "One key for many companies' models. hunt starts on an OpenAI model.",
    provider: AiProvider.OPENAI,
    baseUrl: "https://openrouter.ai/api/v1",
    models: ["openai/gpt-6.1-terra", "google/gemini-3.8-flash"],
    cost: "You buy credit first, at least $5, plus OpenRouter's fee of about 5.5%.",
    data: "Your profile without your contact details, and the postings you add, go to OpenRouter and on to the model's company. hunt asks OpenRouter to skip companies that train on what they're sent.",
    steps: [
      { text: "Sign up or sign in on OpenRouter.", link: { href: "https://openrouter.ai/", label: "OpenRouter" } },
      { text: "Buy at least $5 of credit.", link: { href: "https://openrouter.ai/settings/credits", label: "OpenRouter's credits" } },
      { text: "In its privacy settings, don't allow providers that train on your data, for paid and free models.", link: { href: "https://openrouter.ai/settings/privacy", label: "OpenRouter's privacy settings" } },
      { text: "Create a key and give it a name. Copy it right away and paste it below.", link: { href: OPENROUTER_KEYS, label: "OpenRouter's keys" } },
    ],
    key: { label: "OpenRouter key" },
    help: `${WIKI}/Choosing-an-AI-provider#openai-compatible-servers`,
  },
];

export function aiChoice(id: AiChoiceId): AiChoice {
  return AI_CHOICES.find((choice) => choice.id === id)!;
}

/** Models that don't chat: speech, safety filters, embeddings, images. */
const NOT_CHAT = /whisper|tts|speech|audio|transcri|guard|safeguard|embed|moderation|image|imagen|veo|vision-only|aqa|distil/i;

/**
 * The model to use: the first of `wanted` the server lists (Gemini lists them
 * as models/…), else the first wanted, if the list said nothing. With
 * `anyModel` (hunt), the first chat model the server lists when it has none
 * of them, as models come and go faster than releases.
 */
export function pickModel(wanted: readonly string[], served: readonly string[], anyModel = false): string | null {
  const found = wanted.find((model) => served.some((id) => id === model || id === `models/${model}`));
  if (found) return found;
  if (served.length === 0) return wanted[0] ?? null;
  if (!anyModel) return null;
  return served.find((id) => !NOT_CHAT.test(id))?.replace(/^models\//, "") ?? null;
}

/**
 * Which choice a pasted key is for, by how it starts, so people can paste
 * whatever key they have and hunt does the rest. A Gemini key gets the free
 * plan's warning: the key alone doesn't say whether billing is set up. Null
 * when the key doesn't say (Mistral's keys have no prefix).
 */
export function choiceForKey(key: string): AiChoiceId | null {
  const value = key.trim();
  if (value.startsWith("sk-ant-")) return "anthropic";
  if (value.startsWith("sk-or-")) return "openrouter";
  if (value.startsWith("gsk_")) return "groq";
  if (value.startsWith("AIza")) return "gemini-free";
  if (value.startsWith("sk-")) return "openai";
  return null;
}
