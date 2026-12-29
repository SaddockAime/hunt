// Counting uses in a rolling window, in memory: hunt runs as one process.
// On globalThis, so the dev server's reloads keep the counts.

const uses: Map<string, number[]> = ((globalThis as { __huntRateWindow?: Map<string, number[]> }).__huntRateWindow ??= new Map());

const recent = (key: string, windowMs: number, now: number) => (uses.get(key) ?? []).filter((at) => at + windowMs > now);

/** How long until `key` has a use free; 0 when it has one now. */
export function waitFor(key: string, limit: number, windowMs: number, now = Date.now()): number {
  const times = recent(key, windowMs, now);
  return times.length < limit ? 0 : times[times.length - limit] + windowMs - now;
}

/** Takes one use when there's one free, and gives 0; else how long until there is. */
export function takeUse(key: string, limit: number, windowMs: number, now = Date.now()): number {
  const wait = waitFor(key, limit, windowMs, now);
  if (wait === 0) uses.set(key, [...recent(key, windowMs, now), now]);
  return wait;
}
