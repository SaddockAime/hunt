/** Browser-safe product limits shared by the engine and management UI. */
/** hunt: five, not three: a few kinds of role, remote and where you live, and a city or two near you. */
export const MAX_AGENT_SEARCHES = 5;
/**
 * Requests to each portal in a rolling 24 hours (E22-8: per portal, not in total).
 * hunt: room for two runs of every search (one run used to spend the whole day's);
 * a portal's own quota (JSearch's month, Adzuna's day) still applies on top.
 */
export const AGENT_MAX_SOURCE_REQUESTS_PER_DAY = 2 * MAX_AGENT_SEARCHES;
/** Slots one run can reserve: every search on every portal it may ask. */
export const AGENT_MAX_SLOTS_PER_RUN = 20 * MAX_AGENT_SEARCHES;

/** hunt: how many of a run's best finds get their employer looked up (safety/employer.ts): a few sites, read politely. */
export const AGENT_EMPLOYER_CHECKS_PER_RUN = 5;

/** A small count in words, for messages: "three". */
export const countInWords = (count: number): string => ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"][count] ?? String(count);
