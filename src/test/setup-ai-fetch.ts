import { vi } from "vitest";

// AI providers fetch through undici's own fetch (timed-fetch.ts), which a
// test's stubbed global fetch (test-http.ts) never sees. Here they use the
// global one again; timed-fetch.test.ts tests the real thing.
vi.mock("@/lib/ai/providers/timed-fetch", () => ({
  timedFetch: () => (input: string | URL | Request, init?: RequestInit) => globalThis.fetch(input, init),
}));

// A busy provider is asked again after a pause of seconds (provider.ts); tests don't wait, and set their own delays when they test it.
const { busyRetry } = await import("@/lib/ai/provider");
busyRetry.delaysMs = [];

// The same for a job source's read that's asked once more after a gateway error (job-search/http.ts).
const { readRetry } = await import("@/lib/job-search/http");
readRetry.delaysMs = [];
