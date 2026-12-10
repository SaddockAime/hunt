import { beforeEach, describe, expect, it, vi } from "vitest";

import { checkStillOpen, clearStillOpenCache, closedCue } from "./still-open";

const site = vi.hoisted(() => ({ getSitePage: vi.fn(), robotsAllowed: vi.fn() }));
vi.mock("@/lib/startups/http", () => ({ getSitePage: site.getSitePage }));
vi.mock("@/lib/startups/robots", () => ({ robotsAllowed: site.robotsAllowed }));

const URL_ = "https://jobs.example.org/roles/42";
const page = (html: string) => ({ ok: true as const, html, url: URL_ });
const refused = (status?: number) => ({ ok: false as const, error: "no", status });

beforeEach(() => {
  clearStillOpenCache();
  site.getSitePage.mockReset();
  site.robotsAllowed.mockReset().mockResolvedValue(true);
});

describe("closedCue (hunt)", () => {
  it("finds what a closed posting says, in English and French", () => {
    expect(closedCue("<h1>Designer</h1><p>We are no longer accepting applications for this role.</p>")).toBe("no longer accepting applications");
    expect(closedCue("<div>This position has been filled.</div>")).toBe("position has been filled");
    expect(closedCue("<p>Sorry, this job has expired</p>")).toBe("job has expired");
    expect(closedCue("<p>The vacancy is no longer available.</p>")).toBe("vacancy is no longer available");
    expect(closedCue("<p>Cette offre n&#39;est plus disponible.</p>")).toBe("cette offre n'est plus disponible");
    expect(closedCue("<p>Offre expirée</p>")).toBe("offre expiree");
    expect(closedCue("<p>Les candidatures sont closes.</p>")).toBe("candidatures sont closes");
  });

  it("says nothing about an open posting, and doesn't read scripts or styles", () => {
    expect(closedCue("<h1>Designer</h1><p>Apply by 15 October. We fill positions quickly.</p>")).toBeNull();
    expect(closedCue('<script>var messages = { closed: "This job has expired" }</script><p>Apply now</p>')).toBeNull();
    expect(closedCue("")).toBeNull();
  });
});

describe("checkStillOpen (hunt)", () => {
  it("takes a page that answers and says nothing of the kind as open", async () => {
    site.getSitePage.mockResolvedValue(page("<h1>Designer</h1><p>Apply now.</p>"));
    expect(await checkStillOpen(URL_)).toEqual({ state: "open" });
    expect(site.getSitePage).toHaveBeenCalledWith(URL_, { timeoutMs: 10_000 });
  });

  it("says a page that's gone, or that says so itself, has probably closed", async () => {
    site.getSitePage.mockResolvedValueOnce(refused(404));
    expect(await checkStillOpen(URL_)).toEqual({ state: "closed", why: "The posting's page is gone (the site answered 404). It has probably closed." });
    site.getSitePage.mockResolvedValueOnce(refused(410));
    expect(await checkStillOpen("https://jobs.example.org/roles/43")).toMatchObject({ state: "closed" });
    site.getSitePage.mockResolvedValueOnce(page("<p>This job is no longer available.</p>"));
    expect(await checkStillOpen("https://jobs.example.org/roles/44")).toEqual({ state: "closed", why: "The posting's page says “job is no longer available”. It has probably closed." });
  });

  it("leaves a site alone that refuses, and never asks one whose robots.txt says no", async () => {
    site.getSitePage.mockResolvedValueOnce(refused(403));
    expect(await checkStillOpen(URL_)).toMatchObject({ state: "unknown", why: expect.stringContaining("left it alone") });
    site.getSitePage.mockResolvedValueOnce(refused(429));
    expect(await checkStillOpen("https://jobs.example.org/roles/43")).toMatchObject({ state: "unknown" });
    site.getSitePage.mockResolvedValueOnce(refused());
    expect(await checkStillOpen("https://jobs.example.org/roles/44")).toMatchObject({ state: "unknown", why: expect.stringContaining("couldn't be read") });
    expect(site.getSitePage).toHaveBeenCalledTimes(3);

    site.robotsAllowed.mockResolvedValue(false);
    expect(await checkStillOpen("https://private.example.org/roles/1")).toMatchObject({ state: "unknown", why: expect.stringContaining("asks not to be read") });
    expect(site.getSitePage).toHaveBeenCalledTimes(3);
  });

  it("asks a page once in six hours, whatever it answered", async () => {
    site.getSitePage.mockResolvedValue(refused(403));
    const start = Date.now();
    await checkStillOpen(URL_, start);
    await checkStillOpen(URL_, start + 5 * 60 * 60 * 1000);
    expect(site.getSitePage).toHaveBeenCalledTimes(1);
    await checkStillOpen(URL_, start + 7 * 60 * 60 * 1000);
    expect(site.getSitePage).toHaveBeenCalledTimes(2);
  });

  it("asks nothing for something that isn't a web address", async () => {
    expect(await checkStillOpen("not a link")).toMatchObject({ state: "unknown" });
    expect(await checkStillOpen("mailto:jobs@example.org")).toMatchObject({ state: "unknown" });
    expect(site.robotsAllowed).not.toHaveBeenCalled();
    expect(site.getSitePage).not.toHaveBeenCalled();
  });
});
