import { describe, expect, it } from "vitest";

import { opensSetupGuide, SETUP_RAIL, SETUP_STEPS, setupInProgress, setupStepFromParam } from "./setup-guide";

describe("the setup guide (E21)", () => {
  it("opens by itself only on a fresh account that hasn't seen it", () => {
    expect(opensSetupGuide({ guide: null, name: "", applications: 0 })).toBe(true);
    expect(opensSetupGuide({ guide: null, name: " ", applications: 0 })).toBe(true);
    expect(opensSetupGuide({ guide: null, name: "Jane Doe", applications: 0 })).toBe(false);
    expect(opensSetupGuide({ guide: null, name: "", applications: 1 })).toBe(false);
    expect(opensSetupGuide({ guide: { step: "profile", finished: false }, name: "", applications: 0 })).toBe(false);
  });

  it("goes on where it was left, unless a step is asked for", () => {
    expect(setupStepFromParam(undefined, null)).toBe("start");
    expect(setupStepFromParam(undefined, { step: "profile", finished: false })).toBe("profile");
    expect(setupStepFromParam(undefined, { step: "profile", finished: true })).toBe("start");
    expect(setupStepFromParam("jobs", { step: "profile", finished: false })).toBe("jobs");
    expect(setupStepFromParam("nowhere", null)).toBe("start");
    expect(setupStepFromParam(["profile", "jobs"], null)).toBe("start");
  });

  it("has a CV and the work wanted, after the start, with no AI key needed", () => {
    expect(SETUP_STEPS).toEqual(["start", "profile", "jobs"]);
    expect(SETUP_RAIL.map(({ step }) => step)).toEqual(["profile", "jobs"]);
  });

  it("holds other questions back while it's open", () => {
    expect(setupInProgress(null)).toBe(false);
    expect(setupInProgress({ step: "jobs", finished: false })).toBe(true);
    expect(setupInProgress({ step: "jobs", finished: true })).toBe(false);
  });
});
