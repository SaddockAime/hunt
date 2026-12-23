// hunt: the dashboard's Get started list: the settings that make the most
// difference after the setup guide, in README's order ("Get the most out of
// hunt"). Each one ticks itself when it's done, from what hunt can see.

export type GetStartedState = {
  /** The first profile has its levels, and its workplace was looked at. */
  profile: boolean;
  ai: boolean;
  /** A cover letter template of the user's own. */
  letter: boolean;
  /** At least one job source switched on. */
  jobs: boolean;
  agent: boolean;
  /** A mailbox connected: Google, or another one. */
  mail: boolean;
  notifications: boolean;
  /** Everything was downloaded as an export, at least once. */
  backup: boolean;
};

export type GetStartedItem = { id: keyof GetStartedState; title: string; why: string; href: string; optional: boolean; done: boolean };

const ITEMS: readonly Omit<GetStartedItem, "done">[] = [
  {
    id: "profile",
    title: "Say which levels you're applying for, and where you want to work",
    why: "Scoring and the job agent wait until the levels are set.",
    href: "/profile",
    optional: false,
  },
  {
    id: "letter",
    title: "Write your cover letter template",
    why: "Applications made without AI start from it. It's under Documents, below the file names.",
    href: "/settings?section=documents",
    optional: false,
  },
  {
    id: "jobs",
    title: "Turn on the job sources you want",
    why: "Several are free, with no key.",
    href: "/settings?section=jobs",
    optional: false,
  },
  {
    id: "agent",
    title: "Turn on the job agent",
    why: "It searches and scores every morning. It never applies.",
    href: "/settings?section=agent",
    optional: false,
  },
  {
    id: "backup",
    title: "Download an export",
    why: "Everything in one file. Keep it somewhere safe, away from this computer.",
    href: "/settings?section=data",
    optional: false,
  },
  {
    id: "ai",
    title: "Choose an AI provider",
    why: "For tailored CVs and letters. Gemini, Groq and OpenRouter have free plans.",
    href: "/settings?section=ai",
    optional: true,
  },
  {
    id: "mail",
    title: "Connect your mailbox",
    why: "Gmail, Outlook or any mailbox: send from your own address and see replies next to each application.",
    href: "/settings?section=mailbox",
    optional: true,
  },
  {
    id: "notifications",
    title: "Get the agent's finds on your phone",
    why: "A message when the agent finds something: by email, or on your phone with the free ntfy app.",
    href: "/settings?section=notifications",
    optional: true,
  },
];

/** The list with each item ticked or not, and whether it's worth showing: not once everything needed is done. */
export function getStarted(state: GetStartedState): { items: GetStartedItem[]; done: number; finished: boolean } {
  // With an AI provider, letters are written for each job: the template is only a fallback.
  const items = ITEMS.map((item) => ({ ...item, optional: item.optional || (item.id === "letter" && state.ai), done: state[item.id] }));
  return { items, done: items.filter((item) => item.done).length, finished: items.every((item) => item.done || item.optional) };
}
