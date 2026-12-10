import { describe, expect, it, vi } from "vitest";

import { domainRegisteredAt, registrationDate } from "./rdap";

vi.mock("server-only", () => ({}));
const fakeEnv = vi.hoisted(() => ({ DOSSIER_JOBS_TEST_BASE_URL: undefined as string | undefined }));
vi.mock("@/lib/env", () => ({ env: fakeEnv }));

const answer = { objectClassName: "domain", events: [{ eventAction: "last changed", eventDate: "2026-01-02T00:00:00Z" }, { eventAction: "registration", eventDate: "2014-03-05T10:00:00Z" }] };

describe("registrationDate", () => {
  it("reads the registration event, and nothing else", () => {
    expect(registrationDate(answer)?.toISOString()).toBe("2014-03-05T10:00:00.000Z");
    expect(registrationDate({ events: [{ eventAction: "expiration", eventDate: "2030-01-01T00:00:00Z" }] })).toBeNull();
    expect(registrationDate({ events: [{ eventAction: "registration", eventDate: "soon" }] })).toBeNull();
    expect(registrationDate({ events: "none" })).toBeNull();
    expect(registrationDate(null)).toBeNull();
  });
});

describe("domainRegisteredAt", () => {
  it("asks the end-to-end tests' fake while they run, never a real registry", async () => {
    fakeEnv.DOSSIER_JOBS_TEST_BASE_URL = "http://localhost:3998/";
    const asked = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify(answer)));
    try {
      expect((await domainRegisteredAt("acme.org"))?.getUTCFullYear()).toBe(2014);
      expect(asked).toHaveBeenCalledWith("http://localhost:3998/rdap/domain/acme.org", expect.anything());
    } finally {
      asked.mockRestore();
      fakeEnv.DOSSIER_JOBS_TEST_BASE_URL = undefined;
    }
  });

  it("asks for the domain alone, and reads the date", async () => {
    const fetchImpl = vi.fn(async () => ({ ok: true, text: async () => JSON.stringify(answer) }));
    expect((await domainRegisteredAt("AcmeRelief.org", fetchImpl))?.getUTCFullYear()).toBe(2014);
    expect(fetchImpl).toHaveBeenCalledWith("https://rdap.org/domain/acmerelief.org", expect.objectContaining({ headers: expect.objectContaining({ "user-agent": expect.stringMatching(/^hunt\//) }) }));
  });

  it("says not known when the registry has no answer, fails or sends something else", async () => {
    expect(await domainRegisteredAt("acme.rw", async () => ({ ok: false, text: async () => "" }))).toBeNull();
    expect(await domainRegisteredAt("acme.org", async () => ({ ok: true, text: async () => "<html>" }))).toBeNull();
    expect(
      await domainRegisteredAt("acme.org", async () => {
        throw new Error("offline");
      }),
    ).toBeNull();
    const fetchImpl = vi.fn();
    expect(await domainRegisteredAt("not a domain", fetchImpl)).toBeNull();
    expect(await domainRegisteredAt("localhost", fetchImpl)).toBeNull();
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});
