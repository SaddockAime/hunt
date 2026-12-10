import "server-only";

import { Agent, fetch as undiciFetch } from "undici";

import { env } from "@/lib/env";
import { guardedLookup } from "@/lib/posting-fetch";
import { appVersion } from "@/lib/version";

// hunt: when a web address was registered, from the public registration data
// service (RDAP, RFC 9083). rdap.org sends the question on to the registry
// that knows the domain. Only the domain's name is sent. Some country domains
// have no RDAP: then the answer is "not known", never a warning.

const RDAP_URL = "https://rdap.org/domain/";
const TIMEOUT_MS = 8_000;
const MAX_BYTES = 512 * 1024;

type RdapFetch = (url: string, init: { headers: Record<string, string>; signal: AbortSignal }) => Promise<{ ok: boolean; text: () => Promise<string> }>;

/** Connections that refuse private and local addresses, after every redirect too. */
let agent: Agent | undefined;
const guardedFetch: RdapFetch = (url, init) => undiciFetch(url, { ...init, dispatcher: (agent ??= new Agent({ connect: { lookup: guardedLookup } })) });

/**
 * Where to ask, and how: the public service, through guarded connections. The
 * end-to-end tests ask their fake instead (DOSSIER_JOBS_TEST_BASE_URL, as the
 * job sources and sites do), so no test goes to a real registry.
 */
function registry(): { url: string; ask: RdapFetch } {
  const base = env.DOSSIER_JOBS_TEST_BASE_URL;
  if (!base) return { url: RDAP_URL, ask: guardedFetch };
  return { url: `${base.replace(/\/+$/, "")}/rdap/domain/`, ask: (url, init) => fetch(url, init) };
}

/** The registration date in an RDAP answer; null when it gives none. */
export function registrationDate(answer: unknown): Date | null {
  if (typeof answer !== "object" || answer === null) return null;
  const events = (answer as { events?: unknown }).events;
  if (!Array.isArray(events)) return null;
  for (const event of events) {
    if (typeof event !== "object" || event === null) continue;
    const { eventAction, eventDate } = event as { eventAction?: unknown; eventDate?: unknown };
    if (eventAction !== "registration" || typeof eventDate !== "string") continue;
    const date = new Date(eventDate);
    if (!Number.isNaN(date.getTime())) return date;
  }
  return null;
}

/** When `domain` ("acmerelief.org") was registered; null when the registry doesn't say or can't be asked. Never throws. */
export async function domainRegisteredAt(domain: string, fetchImpl?: RdapFetch): Promise<Date | null> {
  if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(domain)) return null;
  try {
    const { url, ask } = fetchImpl ? { url: RDAP_URL, ask: fetchImpl } : registry();
    const response = await ask(`${url}${encodeURIComponent(domain.toLowerCase())}`, {
      headers: { accept: "application/rdap+json, application/json", "user-agent": `hunt/${appVersion} (self-hosted job search)` },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) return null;
    const text = await response.text();
    if (text.length > MAX_BYTES) return null;
    return registrationDate(JSON.parse(text));
  } catch {
    // Offline, no RDAP for this ending, slow or not JSON: not known.
    return null;
  }
}
