import type { PortalView } from "@/lib/job-search/sources";

import { WIKI, type Instruction } from "./instructions";

// The setup guide's job search step (E21-3, E22-9): where the user looks
// and for what kind of work, then the portals that cover it, several at
// once. Until the market's catalog (E23-4) these are the built-ins.

export type JobKind = "tech" | "any" | "none";

export const JOB_KINDS: readonly { value: JobKind; name: string; description: string }[] = [
  { value: "tech", name: "Mostly tech", description: "Software, design, data and other roles at tech companies." },
  { value: "any", name: "Any kind of job", description: "Every field, from the big job sites. Most need a free key, which takes a few minutes to get." },
  { value: "none", name: "None for now", description: "You'll paste the postings you find yourself. Positions stays off until you switch on a portal in Settings." },
];

/** "Remote, anywhere": only the portals that list jobs in every country. */
export const ANYWHERE = "anywhere";

/** How to set up a built-in portal, in the guide. */
export type PortalGuide = { about: string; cost: string; steps: readonly Instruction[] };

export const PORTAL_GUIDES: Readonly<Record<string, PortalGuide>> = {
  FREEHIRE: {
    about: "Postings read straight from companies' own career pages, mostly tech, in most countries, with their whole text.",
    cost: "Free for personal use, with no key.",
    steps: [],
  },
  RELIEFWEB: {
    about: "Jobs at NGOs, UN agencies and development organisations in every country, from ReliefWeb's official API. Strong in Rwanda and across Africa.",
    cost: "Free, once ReliefWeb has approved an app name for you, which can take a few days. Until then it can't search.",
    steps: [
      {
        text: "Request an app name from ReliefWeb: say it's for your personal job search. Their reply gives you the approved name.",
        link: { href: "https://apidoc.reliefweb.int/#appname", label: "ReliefWeb's app name form" },
      },
      { text: "Enter that app name below." },
    ],
  },
  HIMALAYAS: {
    about: "Remote jobs from Himalayas, with the whole posting. It lists the countries each job is open to, so a search for Rwanda finds the ones you can take from there.",
    cost: "Free, with no key.",
    steps: [],
  },
  MYJOBMAG: {
    about: "Jobs in Kenya from MyJobMag's public feed, for East Africa. It shares a short start of each posting, and hunt reads the rest from the posting's page.",
    cost: "Free, with no key.",
    steps: [],
  },
  GREENHOUSE: {
    about: "The job boards of companies that hire with Greenhouse, read straight from each board, with the whole posting. It starts with boards that hire in Rwanda and East Africa (African Leadership University, One Acre Fund, ALX Africa and others); change the list in Settings.",
    cost: "Free, with no key.",
    steps: [],
  },
  LEVER: {
    about: "The job boards of companies that hire with Lever, read straight from each board. Its list starts empty: add a company's board name, or paste a link to its board, in Settings.",
    cost: "Free, with no key.",
    steps: [],
  },
  ASHBY: {
    about: "The job boards of companies that hire with Ashby, read straight from each board, with pay where it's shown. It starts with M-KOPA and Talent Safari; change the list in Settings.",
    cost: "Free, with no key.",
    steps: [],
  },
  WORKABLE: {
    about: "The job boards of companies that hire with Workable, read straight from each board. It starts with Laterite and Inkomoko, which hire in Rwanda; change the list in Settings.",
    cost: "Free, with no key.",
    steps: [],
  },
  RECRUITEE: {
    about: "The job boards of companies that hire with Recruitee, read straight from each board, with whole postings. Its list starts empty: add a company's name on Recruitee, or paste a link to its board, in Settings.",
    cost: "Free, with no key.",
    steps: [],
  },
  TEAMTAILOR: {
    about: "The career sites of companies that hire with Teamtailor, read from each site's job feed. Its list starts empty: add a company's name on Teamtailor, or paste a link to its career site there, in Settings.",
    cost: "Free, with no key.",
    steps: [],
  },
  BAMBOOHR: {
    about: "The job boards of companies that hire with BambooHR, read straight from each board; a posting's whole text comes when you open it. It starts with Cellulant, Busara and Akros, which hire in Africa; change the list in Settings.",
    cost: "Free, with no key.",
    steps: [],
  },
  WEWORKREMOTELY: {
    about: "Remote jobs from We Work Remotely, many open to people anywhere in the world.",
    cost: "Free, with no key.",
    steps: [],
  },
  ADZUNA: {
    about: "Adzuna's own job index in 19 countries. It shares the start of each posting, and hunt reads the rest from the posting's page.",
    cost: "A free key, with no card. Your account shows how many searches it allows.",
    steps: [
      {
        text: "Sign up as an Adzuna developer. The form asks for an organisation and a website: pick **Personal job search** as what you'll use it for, and enter a page of your own, such as your LinkedIn profile.",
        link: { href: "https://developer.adzuna.com/signup", label: "Adzuna's sign-up" },
      },
      { text: "Your account shows an application ID and a key. Copy both below." },
    ],
  },
  JSEARCH: {
    about: "Postings from LinkedIn, Indeed, Glassdoor and company sites, through Google for Jobs, in most countries.",
    cost: "A free plan with a small number of searches each month, and no card. Its page shows how many.",
    steps: [
      { text: "Sign up on OpenWeb Ninja's developer portal and choose JSearch's free plan.", link: { href: "https://app.openwebninja.com", label: "OpenWeb Ninja" } },
      { text: "Copy your API key and paste it below." },
    ],
  },
  ARBEITSAGENTUR: {
    about: "Germany's Federal Employment Agency: every kind of job in Germany, from its own job board.",
    cost: "Free, with no key. It has no official API, so it's your choice, after its note.",
    steps: [],
  },
};

/** How to set up a portal: a built-in's own guide, or what an added portal says about itself (E23-3). */
export const guideFor = (portal: Pick<PortalView, "id" | "description" | "tag">): PortalGuide => PORTAL_GUIDES[portal.id] ?? { about: portal.description, cost: portal.tag, steps: [] };

/** Whether a portal needs a key of the user's own. */
const needsKey = (portal: Pick<PortalView, "fields">) => portal.fields.some((field) => field.type === "secret");

/**
 * hunt: the text fields a portal still needs filled in before it can
 * search, such as ReliefWeb's approved app name; Adzuna's application ID
 * goes with its key.
 */
export const missingFields = (portal: Pick<PortalView, "id" | "fields">) =>
  portal.fields.filter((field): field is Extract<PortalView["fields"][number], { type: "text" }> => field.type === "text" && !field.value.trim() && !(portal.id === "ADZUNA" && field.name === "appId"));

/** Whether a portal needs a key, or something else of the user's, before it can search. */
export const needsSetup = (portal: Pick<PortalView, "id" | "fields">) => needsKey(portal) || missingFields(portal).length > 0;

/** Its cost at a glance, as the guide's chip says it: "Free", "Needs a key", "Free · needs your app name". */
export function costLabel(portal: Pick<PortalView, "id" | "fields">): string {
  if (needsKey(portal)) return "Needs a key";
  const [missing] = missingFields(portal);
  return missing ? `Free · needs your ${missing.label.toLowerCase()}` : "Free";
}

/** The portals that list jobs where the user looks: in their country, or in every country for remote anywhere. */
export function portalsFor<T extends { countries: readonly string[] | null }>(portals: readonly T[], where: string): T[] {
  return portals.filter((portal) => portal.countries === null || (where !== ANYWHERE && portal.countries.includes(where)));
}

/**
 * Whether a portal starts ticked: free with nothing to fill in, with no note
 * to accept, and for the kind of work asked; for tech work, those for any
 * kind of job too (hunt: the remote boards list tech jobs open to Rwanda).
 */
export function startsTicked(portal: Pick<PortalView, "id" | "fields" | "consent" | "kinds">, kind: JobKind): boolean {
  // hunt: a portal that reads companies' boards starts unticked: the user chooses to read those companies.
  if (portal.fields.some((field) => field.type === "list")) return false;
  return !needsSetup(portal) && portal.consent === null && (portal.kinds.includes(kind) || (kind === "tech" && portal.kinds.includes("any")));
}

export const JOB_SOURCES_HELP = `${WIKI}/Choosing-a-job-source`;
