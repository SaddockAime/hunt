import "server-only";

import { readLimited } from "@/lib/outbound";
import { FETCH_MESSAGES, fetchPosting, htmlText, type FetchedPosting } from "@/lib/posting-fetch";

// hunt: the posting at a link the user pasted (New application, the share
// target, Jump to), by the best way there is: a job system's own public
// posting data when the page itself is built in the browser (Workable), a
// site known to refuse programs said so at once, else the page. One link,
// asked once; nothing about the user goes along, and a site's "no" is never
// worked around.

/** Sites that refuse programs (a login wall, or a 403/429 when hunt asked once): said before asking, without a wait. */
const REFUSING: Readonly<Record<string, string>> = { "linkedin.com": "LinkedIn", "himalayas.app": "Himalayas" };

function refusing(host: string): string | null {
  const name = Object.entries(REFUSING).find(([domain]) => host === domain || host.endsWith(`.${domain}`))?.[1];
  return name ?? null;
}

const WORKABLE_HOST = "apply.workable.com";
const NAME = /^[A-Za-z0-9_-]{1,100}$/;
const TIMEOUT_MS = 10_000;
const MAX_BYTES = 2 * 1024 * 1024;
const USER_AGENT = "Mozilla/5.0 (compatible; hunt; self-hosted job search)";

/** "https://apply.workable.com/j/CODE" or ".../<company>/j/CODE": the company (when the link has it) and the code. */
function workableLink(url: URL): { account: string | null; code: string } | null {
  if (url.hostname !== WORKABLE_HOST) return null;
  const [first, second, third] = url.pathname.split("/").filter(Boolean);
  if (first === "j" && second && NAME.test(second)) return { account: null, code: second };
  if (first && second === "j" && third && NAME.test(first) && NAME.test(third)) return { account: first, code: third };
  return null;
}

const titled = (slug: string) => slug.replace(/[-_]+/g, " ").replace(/\b\p{L}/gu, (letter) => letter.toUpperCase());

/** Workable's short link goes to /<company>/j/<code>: asked once, not followed, so the company is read from where it points. */
async function workableAccount(code: string): Promise<string | null> {
  try {
    const response = await fetch(`https://${WORKABLE_HOST}/j/${code}`, { redirect: "manual", signal: AbortSignal.timeout(TIMEOUT_MS), headers: { "user-agent": USER_AGENT } });
    const where = response.headers.get("location") ?? "";
    const found = /^\/?([A-Za-z0-9_-]{1,100})\/j\/[A-Za-z0-9_-]+/.exec(where.replace(/^https:\/\/apply\.workable\.com/i, ""));
    return found && NAME.test(found[1]) && found[1] !== "j" ? found[1] : null;
  } catch {
    return null;
  }
}

type WorkableJob = Record<string, unknown>;
const str = (value: unknown) => (typeof value === "string" ? value.trim() : "");

/** A posting as a person would paste it, from Workable's own public posting data. */
function workableText(account: string, job: WorkableJob): string {
  const place = job.location && typeof job.location === "object" ? (job.location as Record<string, unknown>) : {};
  const where = [str(place.city), str(place.region), str(place.country)].filter((part, at, all) => part && all.indexOf(part) === at).join(", ");
  const kind = str(job.type).replaceAll("_", " ");
  const workplace = str(job.workplace) === "remote" || job.remote === true ? "Remote" : str(job.workplace) === "hybrid" ? "Hybrid" : "";
  const facts = [where, workplace, kind].filter(Boolean).join(" · ");
  const sections = ["description", "requirements", "benefits"].map((key) => htmlText(str(job[key]))).filter(Boolean);
  return [`${titled(account)}: ${str(job.title)}`, facts, ...sections].filter(Boolean).join("\n\n");
}

async function workable(account: string | null, code: string): Promise<FetchedPosting | null> {
  const company = account ?? (await workableAccount(code));
  if (!company) return null;
  try {
    const response = await fetch(`https://${WORKABLE_HOST}/api/v2/accounts/${company}/jobs/${code}`, { signal: AbortSignal.timeout(TIMEOUT_MS), headers: { accept: "application/json", "user-agent": USER_AGENT } });
    if (!response.ok) return null;
    const body = await readLimited(response, MAX_BYTES);
    if (body === null) return null;
    const job = JSON.parse(body) as WorkableJob;
    if (job.state !== undefined && job.state !== "published") return null;
    const text = workableText(company, job);
    return text.length >= 200 ? { ok: true, text, source: "structured", url: `https://${WORKABLE_HOST}/${company}/j/${code}`, doubtful: false, applyUrl: "" } : null;
  } catch {
    return null;
  }
}

/** The posting at a link, or why it can't be had, in plain words. */
export async function readPostingLink(link: string): Promise<FetchedPosting> {
  let url: URL;
  try {
    url = new URL(link);
  } catch {
    return { ok: false, error: FETCH_MESSAGES.notWeb };
  }
  const site = refusing(url.hostname.toLowerCase());
  if (site) return { ok: false, error: `${site} doesn't let programs read its job pages. Open the posting, copy its text and paste it here.` };
  const known = workableLink(url);
  if (known) {
    // A job system's own posting data when it answers; the page when it doesn't.
    const found = await workable(known.account, known.code);
    if (found) return found;
  }
  return fetchPosting(link);
}
