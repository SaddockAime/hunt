import { describe, expect, it } from "vitest";

import { takeUse, waitFor } from "./rate-window";

const HOUR = 60 * 60_000;
const start = 1_000_000;
let next = 0;
/** A key no other test has used: the counts are kept between tests. */
const fresh = () => `test:${next++}`;

describe("uses in a rolling window", () => {
  it("gives up to the limit, then says how long until the oldest one runs out", () => {
    const key = fresh();
    for (let i = 0; i < 3; i++) expect(takeUse(key, 3, HOUR, start + i * 1000)).toBe(0);
    expect(takeUse(key, 3, HOUR, start + 10_000)).toBe(HOUR - 10_000);
    expect(waitFor(key, 3, HOUR, start + 10_000)).toBe(HOUR - 10_000);
  });

  it("frees one use at a time as each passes out of the window", () => {
    const key = fresh();
    takeUse(key, 2, HOUR, start);
    takeUse(key, 2, HOUR, start + 60_000);
    expect(takeUse(key, 2, HOUR, start + HOUR - 1)).toBe(1);
    expect(takeUse(key, 2, HOUR, start + HOUR)).toBe(0);
    // Now the second one is the oldest.
    expect(takeUse(key, 2, HOUR, start + HOUR)).toBe(60_000);
  });

  it("doesn't count a refused use, or a look at the wait", () => {
    const key = fresh();
    takeUse(key, 1, HOUR, start);
    for (let i = 1; i <= 5; i++) takeUse(key, 1, HOUR, start + i);
    expect(takeUse(key, 1, HOUR, start + HOUR)).toBe(0);

    const looked = fresh();
    for (let i = 0; i < 5; i++) expect(waitFor(looked, 1, HOUR, start)).toBe(0);
    expect(takeUse(looked, 1, HOUR, start)).toBe(0);
  });

  it("counts each key for itself", () => {
    const [mine, theirs] = [fresh(), fresh()];
    takeUse(mine, 1, HOUR, start);
    expect(takeUse(mine, 1, HOUR, start)).toBeGreaterThan(0);
    expect(takeUse(theirs, 1, HOUR, start)).toBe(0);
  });
});
