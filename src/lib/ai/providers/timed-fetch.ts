import "server-only";

import { isIP } from "node:net";

import { Agent, fetch as undiciFetch } from "undici";

import { env } from "@/lib/env";
import { guardedLookup, isPublicAddress } from "@/lib/posting-fetch";

import { AiError } from "../errors";

// Node's fetch gives up on a response whose headers haven't come after 300
// seconds (undici's headersTimeout), and on a body that stalls as long. No AI
// call streams, so the headers only come once the whole answer is written,
// and a call past five minutes failed whatever the timeout said (#228).
// AI requests go through an Agent of their own, whose limits follow the
// provider's timeout. Node's fetch takes no Agent from the undici package
// (its own copy is another version), so they use that package's fetch too.

/** Past the provider's timeout, so its own AbortSignal ends the call first and says it timed out. */
const SLACK_MS = 1_000;

const agents = new Map<number, Agent>();

const PRIVATE_REFUSED = "hunt doesn't connect to addresses on its own network. Use your AI provider's public address.";

/**
 * A fetch for an AI provider's requests, which waits for an answer as long as
 * `timeoutMs` allows. The address is whatever someone typed, so only public
 * ones are reached, unless HUNT_ALLOW_LOCAL_AI is set.
 */
export function timedFetch(timeoutMs: number): typeof fetch {
  const limit = timeoutMs + SLACK_MS;
  const local = env.HUNT_ALLOW_LOCAL_AI === "1";
  let dispatcher = agents.get(limit);
  if (!dispatcher) {
    dispatcher = new Agent({ headersTimeout: limit, bodyTimeout: limit, ...(local ? {} : { connect: { lookup: guardedLookup } }) });
    agents.set(limit, dispatcher);
  }
  return (input, init) => {
    // The SDKs pass an address; a Request from Node's fetch is another class to this one.
    if (input instanceof Request) throw new TypeError("An AI request goes by its address, not as a Request.");
    // An address written as numbers is never looked up, so it's checked here.
    const host = new URL(input).hostname.replace(/^\[|\]$/g, "");
    if (!local && isIP(host) && !isPublicAddress(host)) return Promise.reject(AiError.config(PRIVATE_REFUSED));
    return undiciFetch(input, { ...init, dispatcher } as Parameters<typeof undiciFetch>[1]) as unknown as Promise<Response>;
  };
}
