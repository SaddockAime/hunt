import { describe, expect, it } from "vitest";

import { JOB_SOURCES } from "@/lib/job-search/search";
import { SOURCE_INFO } from "@/lib/job-search/sources";

import { ANYWHERE, costLabel, PORTAL_GUIDES, portalsFor, startsTicked } from "./job-choices";

const portal = (id: (typeof JOB_SOURCES)[number], secret = false, consent: string | null = null) => ({
  id,
  countries: SOURCE_INFO[id].countries ? [...SOURCE_INFO[id].countries] : null,
  kinds: [...SOURCE_INFO[id].kinds],
  fields: secret ? [{ name: "key", label: "Key", type: "secret" as const, keyState: "none" as const, envName: null }] : [],
  consent,
});
const all = [portal("JSEARCH", true), portal("ADZUNA", true), portal("FREEHIRE"), portal("ARBEITSAGENTUR", false, "No official API.")];

describe("the setup guide's portals (E22-9)", () => {
  it("guides every built-in, linking only to https pages", () => {
    for (const id of JOB_SOURCES) expect(PORTAL_GUIDES[id].about, id).not.toBe("");
    for (const step of Object.values(PORTAL_GUIDES).flatMap((guide) => guide.steps)) if (step.link) expect(step.link.href).toMatch(/^https:\/\//);
  });

  it("lists the portals that cover where you look, and for remote anywhere those that cover every country", () => {
    expect(portalsFor(all, "de").map((entry) => entry.id)).toEqual(["JSEARCH", "ADZUNA", "FREEHIRE", "ARBEITSAGENTUR"]);
    expect(portalsFor(all, "se").map((entry) => entry.id)).toEqual(["JSEARCH", "FREEHIRE"]);
    expect(portalsFor(all, ANYWHERE).map((entry) => entry.id)).toEqual(["JSEARCH", "FREEHIRE"]);
  });

  it("starts ticked only what's free, needs no note, and is for the kind of work", () => {
    expect(all.filter((entry) => startsTicked(entry, "tech")).map((entry) => entry.id)).toEqual(["FREEHIRE"]);
    expect(all.filter((entry) => startsTicked(entry, "any")).map((entry) => entry.id)).toEqual([]);
  });

  it("ticks the free boards for any job when looking for tech work, but not one that needs an app name first (hunt)", () => {
    const wwr = portal("WEWORKREMOTELY");
    const reliefweb = { ...portal("RELIEFWEB"), fields: [{ name: "appname", label: "App name", type: "text" as const, value: "" }] };
    expect(startsTicked(wwr, "tech")).toBe(true);
    expect(startsTicked(reliefweb, "tech")).toBe(false);
    expect(startsTicked(reliefweb, "any")).toBe(false);
    expect(costLabel(reliefweb)).toBe("Free · needs your app name");
    expect(costLabel({ ...reliefweb, fields: [{ ...reliefweb.fields[0], value: "hunt-aline" }] })).toBe("Free");
    expect(costLabel(portal("JSEARCH", true))).toBe("Needs a key");
    expect(PORTAL_GUIDES.RELIEFWEB.about).not.toMatch(/public feeds/);
  });

  it("doesn't start a company board portal ticked: the user chooses to read those companies (hunt)", () => {
    const greenhouse = { ...portal("GREENHOUSE"), fields: [{ name: "boards", label: "Boards", type: "list" as const, value: "alu", max: 25, help: null }] };
    expect(startsTicked(greenhouse, "tech")).toBe(false);
    expect(startsTicked(greenhouse, "any")).toBe(false);
    expect(costLabel(greenhouse)).toBe("Free");
  });
});
