import { describe, expect, it } from "vitest";

import { AGENT_MAX_SLOTS_PER_RUN, AGENT_MAX_SOURCE_REQUESTS_PER_DAY, countInWords, MAX_AGENT_SEARCHES } from "./limits";

describe("the agent's limits (hunt)", () => {
  it("keeps five searches and room for two full runs a day on each portal", () => {
    expect(MAX_AGENT_SEARCHES).toBe(5);
    expect(AGENT_MAX_SOURCE_REQUESTS_PER_DAY).toBe(2 * MAX_AGENT_SEARCHES);
    expect(AGENT_MAX_SLOTS_PER_RUN).toBeGreaterThanOrEqual(MAX_AGENT_SEARCHES * 6);
    expect([3, 5, 12].map(countInWords)).toEqual(["three", "five", "12"]);
  });
});
