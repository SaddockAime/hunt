import "server-only";

import { getSitePage } from "@/lib/startups/http";
import { robotsAllowed } from "@/lib/startups/robots";

// hunt: "Still open?". Before the user spends time on an application, one
// polite request to the posting's own page: a page that's gone, or that says
// it no longer takes applications, is said so. Only ever one request per
// posting in six hours, under hunt's own name, and only where the site's
// robots.txt allows it; a site that refuses (403, 429) is left alone and the
// answer is "couldn't check". Nothing about the user goes along: it's a plain
// GET of a public page.

export type StillOpen =
  /** The page answered and nothing on it says the job is closed. Not a promise that it's open. */
  | { state: "open" }
  | { state: "closed"; why: string }
  /** It couldn't be checked; the user looks for themselves. */
  | { state: "unknown"; why: string };

/** What a page says when the job is gone, in English and French. Lower case, without accents. */
const CLOSED_CUES: readonly RegExp[] = [
  /no longer accepting applications/,
  /not accepting (?:new )?applications/,
  /applications? (?:are|is|have|has)(?: now)? closed/,
  /(?:job|position|posting|vacancy|role|opening|listing|advert)(?: you are looking for)? (?:is|has been|was) (?:no longer (?:available|open|active)|closed|filled|expired|removed|taken down)/,
  /(?:job|position|posting|vacancy|role|opening|listing|advert) (?:has|is) (?:now )?(?:expired|closed|been filled)/,
  /(?:job|position|posting|vacancy|listing) (?:not found|no longer exists)/,
  /this (?:job|position|vacancy|posting) has expired/,
  /cette offre (?:n'est plus (?:disponible|en ligne|d'actualite)|a expire|est (?:expiree|cloturee|pourvue))/,
  /(?:offre|annonce) (?:expiree|cloturee|pourvue|archivee)/,
  /le poste (?:a ete|est) pourvu/,
  /candidatures? (?:sont |est )?clo(?:ses?|turees?)/,
];

/** The page's words: no scripts, styles or tags, lower case, without accents. */
function wordsOf(html: string): string {
  return html
    .replace(/<(script|style|noscript|template)\b[\s\S]*?<\/\1>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;|&#160;/gi, " ")
    .replace(/&#0?39;|&apos;|&rsquo;|[‘’]/gi, "'")
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/\s+/g, " ");
}

/** What the page says about being closed, as it's written there; null when it says nothing of the kind. */
export function closedCue(html: string): string | null {
  const text = wordsOf(html);
  for (const cue of CLOSED_CUES) {
    const found = cue.exec(text);
    if (found) return found[0];
  }
  return null;
}

const KEEP_MS = 6 * 60 * 60 * 1000;
const TIMEOUT_MS = 10_000;
const known = new Map<string, { answer: StillOpen; at: number }>();

const LOOK = "Open the posting to see for yourself.";

/**
 * Whether a posting's page still seems to take applications. Asked once per
 * address in six hours, whatever the answer.
 */
export async function checkStillOpen(link: string, now = Date.now()): Promise<StillOpen> {
  let url: URL;
  try {
    url = new URL(link);
  } catch {
    return { state: "unknown", why: `That link isn't a web address. ${LOOK}` };
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return { state: "unknown", why: `That link isn't a web address. ${LOOK}` };
  const key = url.toString();
  const kept = known.get(key);
  if (kept && now - kept.at < KEEP_MS) return kept.answer;

  const answer = await ask(key);
  if (known.size > 500) known.clear();
  known.set(key, { answer, at: now });
  return answer;
}

async function ask(url: string): Promise<StillOpen> {
  if (!(await robotsAllowed(url))) return { state: "unknown", why: `The site asks not to be read by programs, so hunt didn't check. ${LOOK}` };
  const page = await getSitePage(url, { timeoutMs: TIMEOUT_MS });
  if (!page.ok) {
    if (page.status === 404 || page.status === 410) return { state: "closed", why: `The posting's page is gone (the site answered ${page.status}). It has probably closed.` };
    if (page.status === 401 || page.status === 403 || page.status === 429) return { state: "unknown", why: `The site didn't let hunt read the page, so hunt left it alone. ${LOOK}` };
    return { state: "unknown", why: `The posting's page couldn't be read just now. ${LOOK}` };
  }
  const cue = closedCue(page.html);
  return cue ? { state: "closed", why: `The posting's page says “${cue}”. It has probably closed.` } : { state: "open" };
}

/** Forgets what was asked, for the tests. */
export function clearStillOpenCache(): void {
  known.clear();
}
