import { afterEach, describe, expect, it, vi } from "vitest";

import { json, stubFetch } from "@/lib/ai/test-http";

import { readPostingLink } from "./posting-sources";

vi.mock("@/lib/posting-fetch", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/posting-fetch")>()), fetchPosting: vi.fn(async () => ({ ok: false as const, error: "the page" })) }));

afterEach(() => vi.unstubAllGlobals());

const job = {
  shortcode: "B298FEDFEF",
  title: "Partnerships and Advocacy Manager- Rwanda",
  state: "published",
  type: "full",
  workplace: "on_site",
  remote: false,
  location: { city: "Kigali", country: "Rwanda", region: "Kigali City" },
  description: "<p><strong>ABOUT INKOMOKO</strong></p><p>Inkomoko supports entrepreneurs to grow their businesses in order to improve livelihoods, create jobs, and help communities thrive across East and Central Africa.</p>",
  requirements: "<h3>Education &amp; Experience</h3><ul><li>Bachelor's degree in a related field</li><li>Five years of experience</li></ul>",
  benefits: "<p>Health cover and a learning budget.</p>",
};

describe("readPostingLink", () => {
  it("reads a Workable link from Workable's own posting data: the short link's company from where it points, then the posting", async () => {
    const requests = stubFetch(({ url }) =>
      url.pathname === "/j/B298FEDFEF" ? new Response(null, { status: 301, headers: { location: "https://apply.workable.com/inkomoko/j/B298FEDFEF" } }) : json(job),
    );
    const found = await readPostingLink("https://apply.workable.com/j/B298FEDFEF");
    expect(requests.map(({ url }) => url.pathname)).toEqual(["/j/B298FEDFEF", "/api/v2/accounts/inkomoko/jobs/B298FEDFEF"]);
    expect(found).toMatchObject({ ok: true, source: "structured", doubtful: false, url: "https://apply.workable.com/inkomoko/j/B298FEDFEF" });
    if (!found.ok) return;
    expect(found.text.split("\n\n")).toEqual([
      "Inkomoko: Partnerships and Advocacy Manager- Rwanda",
      "Kigali, Kigali City, Rwanda · full",
      expect.stringContaining("ABOUT INKOMOKO"),
      expect.stringContaining("Bachelor's degree in a related field"),
      "Health cover and a learning budget.",
    ]);
  });

  it("asks only once for a link that has the company in it", async () => {
    const requests = stubFetch(() => json(job));
    await readPostingLink("https://apply.workable.com/inkomoko/j/B298FEDFEF/");
    expect(requests.map(({ url }) => url.pathname)).toEqual(["/api/v2/accounts/inkomoko/jobs/B298FEDFEF"]);
  });

  it("falls back to the page when Workable's data isn't there, and never asks for a name that isn't one", async () => {
    stubFetch(() => json({ error: "nope" }, { status: 404 }));
    expect(await readPostingLink("https://apply.workable.com/inkomoko/j/B298FEDFEF")).toEqual({ ok: false, error: "the page" });
    const requests = stubFetch(() => json(job));
    expect(await readPostingLink("https://apply.workable.com/in%2Fkomoko/j/B298FEDFEF")).toEqual({ ok: false, error: "the page" });
    expect(requests).toHaveLength(0);
  });

  it("says at once that a site known to refuse programs does, without asking it", async () => {
    const requests = stubFetch(() => json({}));
    for (const link of ["https://www.linkedin.com/jobs/view/3900000000", "https://himalayas.app/companies/acme/jobs/designer"]) {
      expect(await readPostingLink(link)).toEqual({ ok: false, error: expect.stringContaining("doesn't let programs read its job pages") });
    }
    expect(requests).toHaveLength(0);
  });

  it("reads any other link as a page", async () => {
    expect(await readPostingLink("https://careers.example.com/o/sql-developer")).toEqual({ ok: false, error: "the page" });
    expect(await readPostingLink("not a link")).toMatchObject({ ok: false });
  });
});
