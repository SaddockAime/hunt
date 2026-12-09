import { AiProvider } from "@/generated/prisma/enums";

import { WIKI, type Instruction } from "./instructions";

// The setup guide's AI step (E21-2): what people care about first, then one
// or two providers for it, each with what it costs, where the data goes and
// the steps to a key. Free hosted tiers aren't offered: Google's may train on
// what's sent and have people read it, Mistral's says it may train, and
// OpenRouter's free models can go to providers that do. Resumes don't belong
// there (decided 5 November 2026). The only free choice is your own computer.
//
// hunt: free hosted tiers are offered after all (decided 10 December 2026),
// because most job seekers hunt is for can't buy credit with a card. They're
// a priority of their own, and each says plainly, before the key is pasted,
// what the free tier may do with what's sent (`warning`). OpenRouter's free
// models stay out: Dossier asks OpenRouter to refuse providers that train on
// what they're sent (servers.ts), and that leaves almost no free ones.

export type AiPriority = "private" | "free" | "writing" | "cost" | "other";

export const AI_PRIORITIES: readonly { value: AiPriority; name: string; description: string }[] = [
  {
    value: "private",
    name: "Free and private",
    description: "AI that runs on your own computer: nothing leaves it, and it costs nothing. It needs a recent computer, and writing takes minutes rather than seconds.",
  },
  {
    value: "free",
    name: "Free, online",
    description: "A free plan from Google or Groq: no card, and fast. In return, what you send may be used to improve their AI. Read the warning before you choose.",
  },
  { value: "writing", name: "Best writing", description: "The best-known AI companies. You buy a little credit, and pay for what you use." },
  { value: "cost", name: "Lowest cost", description: "Smaller models from Google and Mistral that cost less. You buy a little credit, and pay for what you use." },
  { value: "other", name: "Something else", description: "OpenRouter, which reaches many companies' models with one key, or an AI server you already have." },
];

export type AiChoiceId = "lmstudio" | "ollama" | "gemini-free" | "groq" | "openai" | "anthropic" | "gemini" | "mistral" | "openrouter";

export type AiChoice = {
  id: AiChoiceId;
  priority: AiPriority;
  name: string;
  /** Who's behind it, or what it is, in a few words. */
  about: string;
  provider: AiProvider;
  /** A hosted one's address; a local one is looked for on this computer instead (LOCAL_ADDRESSES). */
  baseUrl: string;
  /** Models in the order Dossier would pick them; the first one the account has is used. Empty for a local one, whose models are the user's. */
  models: readonly string[];
  cost: string;
  data: string;
  /** For a local one: what the computer needs. */
  needs?: string;
  steps: readonly Instruction[];
  /** The key to paste, if any. */
  key: { label: string; startsWith?: string } | null;
  help: string;
  /**
   * hunt: what a free tier may do with what's sent, shown before the key is
   * pasted. Only free hosted choices have one.
   */
  warning?: string;
  /** hunt: when none of `models` is offered, use the first chat model the account has (for providers whose model names change often). */
  anyModel?: boolean;
};

const OPENROUTER_KEYS = "https://openrouter.ai/keys";

export const AI_CHOICES: readonly AiChoice[] = [
  {
    id: "lmstudio",
    priority: "private",
    name: "LM Studio",
    about: "An app that runs AI models on your computer, with no typing of commands.",
    provider: AiProvider.LMSTUDIO,
    baseUrl: "",
    models: [],
    cost: "Free.",
    data: "Nothing leaves your computer.",
    needs: "16 GB of memory or more works best; on Windows, a graphics card with 4 GB of its own memory helps a lot. Apple computers need an M-series chip.",
    steps: [
      { text: "Download LM Studio and install it.", link: { href: "https://lmstudio.ai/download", label: "LM Studio's download page" } },
      { text: "Open its **Discover** tab, search for **Qwen**, and download a 7B model. It's a download of a few gigabytes." },
      { text: "Open the **Developer** tab and switch the server on at the top. Leave LM Studio open." },
      { text: "If Dossier runs on another computer in your home, turn on **Serve on Local Network** in the server's settings." },
      { text: "Press **Find LM Studio** below." },
    ],
    key: null,
    help: `${WIKI}/Choosing-an-AI-provider#lm-studio`,
  },
  {
    id: "ollama",
    priority: "private",
    name: "Ollama",
    about: "Runs AI models on your computer. Getting a model takes one typed command.",
    provider: AiProvider.LOCAL,
    baseUrl: "",
    models: [],
    cost: "Free.",
    data: "Nothing leaves your computer, as long as you use a model that runs on it. Models whose names end in “cloud” run on Ollama's servers instead.",
    needs: "A recent computer: models are a download of several gigabytes, and they're slow without a strong graphics card. On a Mac, macOS Sonoma or newer.",
    steps: [
      { text: "Download Ollama and install it.", link: { href: "https://ollama.com/download", label: "Ollama's download page" } },
      { text: "Open a terminal (on Windows, **PowerShell**), type **ollama pull qwen2.5:7b** and press Enter. It downloads about 5 GB." },
      { text: "Leave Ollama running, then press **Find Ollama** below." },
    ],
    key: null,
    help: `${WIKI}/Choosing-an-AI-provider#local-model-with-ollama`,
  },
  {
    id: "gemini-free",
    priority: "free",
    name: "Gemini (free)",
    about: "Google's AI on its free plan, through Google AI Studio. No card needed.",
    provider: AiProvider.OPENAI,
    baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai",
    models: ["gemini-3.5-flash-lite", "gemini-3.8-flash"],
    anyModel: true,
    cost: "No charge, within the free plan's daily limits, which are plenty for one person's job search.",
    data: "Your profile without your contact details, and the postings you add, go to Google.",
    warning:
      "On the free plan, Google may use what you send to improve its products, and people at Google may read it. hunt leaves out your name, email, phone and address, but your work history, education and skills are sent. If that's not OK, choose AI on your own computer, or Gemini with billing set up.",
    steps: [
      { text: "Sign in to Google AI Studio with your Google account and accept its terms.", link: { href: "https://aistudio.google.com/", label: "Google AI Studio" } },
      { text: "On the **API keys** page, press **Create API key**. Don't set up billing: that's the paid plan.", link: { href: "https://aistudio.google.com/api-keys", label: "AI Studio's API keys" } },
      { text: "Copy the key, which starts with AIza, and paste it below." },
    ],
    key: { label: "Gemini API key", startsWith: "AIza" },
    help: "https://ai.google.dev/gemini-api/terms",
  },
  {
    id: "groq",
    priority: "free",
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
    key: { label: "Groq API key", startsWith: "gsk_" },
    help: "https://groq.com/privacy-policy/",
  },
  {
    id: "openai",
    priority: "writing",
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
    key: { label: "OpenAI API key", startsWith: "sk-" },
    help: `${WIKI}/Choosing-an-AI-provider#openai`,
  },
  {
    id: "anthropic",
    priority: "writing",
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
    key: { label: "Claude API key", startsWith: "sk-ant-" },
    help: `${WIKI}/Choosing-an-AI-provider#anthropic`,
  },
  {
    id: "gemini",
    priority: "cost",
    name: "Gemini",
    about: "Google's AI, through Google AI Studio.",
    provider: AiProvider.OPENAI,
    baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai",
    models: ["gemini-3.5-flash-lite", "gemini-3.8-flash"],
    cost: "You set up billing and buy credit first, at least $5. A Google AI subscription doesn't cover it.",
    data: "Your profile without your contact details, and the postings you add, go to Google. With billing set up, Google doesn't use them to improve its products. Without it, Google may, and people may read them: that's why billing comes first.",
    steps: [
      { text: "Sign in to Google AI Studio with your Google account and accept its terms.", link: { href: "https://aistudio.google.com/", label: "Google AI Studio" } },
      {
        text: "On the **API keys** page, press **Set up billing**, link a billing account and buy at least $5 of credit. Do this before you use the key.",
        link: { href: "https://aistudio.google.com/api-keys", label: "AI Studio's API keys" },
      },
      { text: "On the same page, press **Create API key**, copy it and paste it below." },
    ],
    key: { label: "Gemini API key" },
    help: `${WIKI}/Choosing-an-AI-provider#gemini`,
  },
  {
    id: "mistral",
    priority: "cost",
    name: "Mistral",
    about: "A French AI company.",
    provider: AiProvider.MISTRAL,
    baseUrl: "https://api.mistral.ai/v1",
    models: ["mistral-small-2603", "mistral-small-latest"],
    cost: "You turn on pay-as-you-go and add credit first. Mistral's Pro subscription includes a little API credit each month.",
    data: "Your profile without your contact details, and the postings you add, go to Mistral. It may use them to improve its models until you switch that off, which is one of the steps.",
    steps: [
      { text: "Sign up or sign in on Mistral's console.", link: { href: "https://console.mistral.ai/", label: "Mistral's console" } },
      { text: "Under **Billing**, add a payment method, turn on pay-as-you-go and press **Add credits**." },
      { text: "In the **Admin Panel**, open **Privacy** and switch off **Anonymous improvement data**." },
      {
        text: "Open **API keys** and create a key. Copy it right away: it's shown only once. Paste it below.",
        link: { href: "https://console.mistral.ai/api-keys", label: "Mistral's API keys" },
      },
    ],
    key: { label: "Mistral API key" },
    help: `${WIKI}/Choosing-an-AI-provider#mistral`,
  },
  {
    id: "openrouter",
    priority: "other",
    name: "OpenRouter",
    about: "One key for many companies' models. Dossier starts on an OpenAI model.",
    provider: AiProvider.OPENAI,
    baseUrl: "https://openrouter.ai/api/v1",
    models: ["openai/gpt-6.1-terra", "google/gemini-3.8-flash"],
    cost: "You buy credit first, at least $5, plus OpenRouter's fee of about 5.5%.",
    data: "Your profile without your contact details, and the postings you add, go to OpenRouter and on to the model's company. Dossier asks OpenRouter to skip companies that train on what they're sent.",
    steps: [
      { text: "Sign up or sign in on OpenRouter.", link: { href: "https://openrouter.ai/", label: "OpenRouter" } },
      { text: "Buy at least $5 of credit.", link: { href: "https://openrouter.ai/settings/credits", label: "OpenRouter's credits" } },
      { text: "In its privacy settings, don't allow providers that train on your data, for paid and free models.", link: { href: "https://openrouter.ai/settings/privacy", label: "OpenRouter's privacy settings" } },
      { text: "Create a key and give it a name. Copy it right away and paste it below.", link: { href: OPENROUTER_KEYS, label: "OpenRouter's keys" } },
    ],
    key: { label: "OpenRouter key", startsWith: "sk-or-" },
    help: `${WIKI}/Choosing-an-AI-provider#openai-compatible-servers`,
  },
];

export function aiChoice(id: AiChoiceId): AiChoice {
  return AI_CHOICES.find((choice) => choice.id === id)!;
}

/** Where a model on this computer usually answers: without Docker, from Docker on the same computer, and Compose's Ollama service. */
export const LOCAL_ADDRESSES: Record<"lmstudio" | "ollama", readonly string[]> = {
  lmstudio: ["http://localhost:1234", "http://host.docker.internal:1234"],
  ollama: ["http://localhost:11434", "http://host.docker.internal:11434", "http://ollama:11434"],
};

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
 * hunt: which choice a pasted key is for, by how it starts, so people can
 * paste whatever key they have and hunt does the rest. Gemini keys go to the
 * free plan's choice: the key alone doesn't say whether billing is set up,
 * and the free plan's warning is the one to read. Null when the key doesn't
 * say (Mistral's keys have no prefix).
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

/** Which of the guide's choices a saved provider and address are, if any. */
export function choiceOf(provider: AiProvider, baseUrl: string): AiChoiceId | null {
  if (provider === AiProvider.LMSTUDIO) return "lmstudio";
  if (provider === AiProvider.LOCAL) return "ollama";
  const host = URL.canParse(baseUrl) ? new URL(baseUrl).hostname : "";
  // A free plan shares its address with the paid one (Gemini), which is the one named then.
  const matches = AI_CHOICES.filter((choice) => choice.provider === provider && choice.baseUrl && new URL(choice.baseUrl).hostname === host);
  return (matches.find((choice) => choice.priority !== "free") ?? matches[0])?.id ?? null;
}
