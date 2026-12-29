import { describe, expect, it, vi } from "vitest";

import { encryptSecret, JOB_SOURCE_KEY } from "@/lib/secrets";
import { JOB_SOURCES } from "@/lib/job-search/search";

import { credentialsFor, enabledPortals, jobSearchView, portalSetup, requestContext, resolveJobSearchConfig } from "./config";
import { JobSearchError } from "./errors";

vi.mock("@/lib/env", () => ({ env: { DOSSIER_SECRET: "a".repeat(32) } }));

const nothingSaved = { portals: null, portalKeysEnc: {} };
const saved = (portals: Record<string, { on: boolean; fields?: Record<string, string> }>, keys: Record<string, Record<string, string>> = {}) => ({
  portals: Object.fromEntries(Object.entries(portals).map(([id, portal]) => [id, { fields: {}, ...portal }])),
  portalKeysEnc: keys,
});
const problem = (work: () => unknown) => {
  try {
    work();
  } catch (error) {
    return error instanceof JobSearchError ? [error.problem, error.message] : error;
  }
  return null;
};

describe("resolveJobSearchConfig", () => {
  it("has every portal off until one is switched on", () => {
    const config = resolveJobSearchConfig(nothingSaved);
    expect(enabledPortals(config)).toEqual([]);
    expect(jobSearchView(config).portals.map((portal) => [portal.id, portal.on])).toEqual(JOB_SOURCES.map((id) => [id, false]));
  });

  it("switches on any number of portals, each with its own fields and keys, decrypted", () => {
    const config = resolveJobSearchConfig(
      saved({ JSEARCH: { on: true, fields: { host: "rapidapi" } }, FREEHIRE: { on: true }, ADZUNA: { on: false, fields: { appId: "app-1" } } }, { JSEARCH: { key: encryptSecret(JOB_SOURCE_KEY, "js-key") } }),
    );
    expect(enabledPortals(config)).toEqual(["JSEARCH", "FREEHIRE"]);
    expect(credentialsFor(config, "JSEARCH")).toEqual({ host: "rapidapi", key: "js-key" });
    expect(credentialsFor(config, "FREEHIRE")).toEqual({});
    // The view says a key is there, never what it is, and holds only plain values (it goes to the browser).
    expect(JSON.parse(JSON.stringify(jobSearchView(config)))).toEqual(jobSearchView(config));
    const view = JSON.stringify(jobSearchView(config));
    expect(view).not.toContain("js-key");
    expect(jobSearchView(config).portals[0].fields).toEqual([
      { name: "key", label: "API key", type: "secret", keyState: "set" },
      { name: "host", label: "Key from", type: "choice", value: "rapidapi", options: [{ value: "openwebninja", label: "OpenWeb Ninja" }, { value: "rapidapi", label: "RapidAPI" }] },
    ]);
  });

  it("starts a company board portal's list with the boards its config names, until the user saves one, an empty one included (hunt)", () => {
    const boards = (config: ReturnType<typeof resolveJobSearchConfig>, id: string) => jobSearchView(config).portals.find((portal) => portal.id === id)!.fields.find((field) => field.name === "boards");
    const fresh = resolveJobSearchConfig(nothingSaved);
    expect(boards(fresh, "GREENHOUSE")).toMatchObject({ type: "list", value: expect.stringContaining("alu\noneacrefund\n") });
    expect(boards(fresh, "WORKABLE")).toMatchObject({ value: "laterite\ninkomoko" });
    // Switching it on doesn't ask for a list: it has one.
    expect(credentialsFor(resolveJobSearchConfig(saved({ ASHBY: { on: true } })), "ASHBY").boards).toBe("m-kopa\ntalentsafari");
    expect(boards(resolveJobSearchConfig(saved({ WORKABLE: { on: true, fields: { boards: "acme" } } })), "WORKABLE")).toMatchObject({ value: "acme" });
    const emptied = resolveJobSearchConfig(saved({ WORKABLE: { on: true, fields: { boards: "" } } }));
    expect(boards(emptied, "WORKABLE")).toMatchObject({ value: "" });
    expect(problem(() => credentialsFor(emptied, "WORKABLE"))).toEqual(["no-key", expect.any(String)]);
    // Lever has no list of its own to start with.
    expect(problem(() => credentialsFor(resolveJobSearchConfig(saved({ LEVER: { on: true } })), "LEVER"))).toEqual(["no-key", expect.any(String)]);
  });

  it("refuses a choice that isn't an option", () => {
    const odd = resolveJobSearchConfig(saved({ JSEARCH: { on: true, fields: { host: "elsewhere" } } }, { JSEARCH: { key: encryptSecret(JOB_SOURCE_KEY, "k") } }));
    expect(credentialsFor(odd, "JSEARCH").host).toBe("openwebninja");
  });

  it("says when a saved key can't be read", () => {
    const config = resolveJobSearchConfig(saved({ ADZUNA: { on: true, fields: { appId: "a" } } }, { ADZUNA: { key: "not-decryptable" } }));
    expect(portalSetup(config, "ADZUNA")!.keys.key.state).toBe("unreadable");
    expect(problem(() => credentialsFor(config, "ADZUNA"))).toEqual(["no-key", expect.stringContaining("can't be read")]);
  });

  it("says what's missing, and refuses a source that isn't listed", () => {
    const config = resolveJobSearchConfig(saved({ JSEARCH: { on: true }, ADZUNA: { on: true, fields: { appId: "a" } } }));
    expect(problem(() => credentialsFor(config, "JSEARCH"))).toEqual(["no-key", "Add your JSearch key in Settings → Job sources first."]);
    expect(problem(() => credentialsFor(config, "ADZUNA"))).toEqual(["no-key", "Add your Adzuna app ID and key in Settings → Job sources first."]);
    expect(problem(() => credentialsFor(config, "GONE"))).toEqual(["off", expect.any(String)]);
  });
});

describe("requestContext", () => {
  it("leaves sources at their own address, unless the end-to-end tests point them at a fake", () => {
    expect(requestContext("JSEARCH", undefined)).toEqual({});
    expect(requestContext("ADZUNA", "http://localhost:3101/")).toEqual({ baseUrl: "http://localhost:3101/adzuna" });
  });
});
