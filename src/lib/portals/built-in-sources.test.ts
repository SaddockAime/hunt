import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { json, stubFetch } from "@/lib/ai/test-http";
import { clearJobSearchCache } from "@/lib/job-search/cache";
import { EMPTY_QUERY } from "@/lib/job-search/search";

import { builtInPortal } from "./built-in";
import { portalAdapter } from "./engine";

// hunt's own sources, read from answers recorded from the real services
// (shortened): what each gives Find jobs, and what each asks of its service.

vi.mock("@/lib/startups/robots", () => ({ robotsAllowed: async () => true, robotsAnswered: async () => true }));
vi.mock("@/lib/posting-fetch", () => ({ fetchPosting: vi.fn(), guardedLookup: vi.fn() }));

const himalayas = portalAdapter(builtInPortal("HIMALAYAS")!);
const myjobmag = portalAdapter(builtInPortal("MYJOBMAG")!);
const xml = (body: string) => new Response(body, { headers: { "content-type": "application/rss+xml" } });

beforeEach(() => (vi.unstubAllGlobals(), clearJobSearchCache()));
afterEach(() => vi.unstubAllGlobals());

describe("Himalayas", () => {
  const job = {
    title: "Product Designer",
    companyName: "TensorPass",
    locationRestrictions: ["Rwanda", "Kenya"],
    minSalary: 90,
    maxSalary: 155,
    salaryPeriod: "hourly",
    currency: "USD",
    pubDate: 1797512407,
    description: "<p>About <strong>us</strong></p><p>We design.</p>",
    applicationLink: "https://himalayas.app/companies/tensorpass/jobs/product-designer?utm_source=api",
    guid: "https://himalayas.app/companies/tensorpass/jobs/product-designer",
  };

  it("asks for the search in the country, newest first, a page at a time, with no key", async () => {
    const requests = stubFetch(() => json({ totalCount: 41, limit: 20, offset: 0, jobs: [job] }));
    const page = await himalayas.search({ ...EMPTY_QUERY, keywords: "designer", country: "rw" }, {}, null);
    const [{ url, headers }] = requests;
    expect(`${url.origin}${url.pathname}`).toBe("https://himalayas.app/jobs/api/search");
    expect([...url.searchParams]).toEqual([["q", "designer"], ["country", "RW"], ["sort", "recent"], ["page", "1"]]);
    expect(headers.get("authorization")).toBeNull();
    expect(page.next).toBe("page:2");
  });

  it("reads each job with its whole text, where it's open to, its pay and the link to apply with, unchanged", async () => {
    stubFetch(() => json({ totalCount: 1, jobs: [job, { ...job, guid: "g2", locationRestrictions: [], minSalary: null, maxSalary: null }] }));
    const page = await himalayas.search({ ...EMPTY_QUERY, keywords: "designer", country: "rw" }, {}, null);
    expect(page.postings[0]).toMatchObject({
      source: "HIMALAYAS",
      title: "Product Designer",
      company: "TensorPass",
      place: "Rwanda, Kenya",
      remote: true,
      salary: "USD 90–155 an hour",
      postedAt: "2026-12-17T13:00:07.000Z",
      url: job.applicationLink,
      complete: true,
    });
    expect(page.postings[0].description).toBe("About us\nWe design.");
    expect(page.postings[1]).toMatchObject({ place: "Worldwide", salary: "" });
  });

  it("is searched for any country, and only for remote work", () => {
    expect(builtInPortal("HIMALAYAS")).toMatchObject({ countries: null, remoteOnly: true, credit: { link: "https://himalayas.app" } });
  });
});

describe("MyJobMag Kenya", () => {
  const feed = `<?xml version="1.0" encoding="iso-8859-1"?><rss version="2.0"><channel><title>MyJobMag</title>
<item><title><![CDATA[Human Capital Business Partner at Old Mutual Kenya]]></title><link><![CDATA[https://www.myjobmag.co.ke/jobs/human-capital-business-partner-at-old-mutual-kenya]]></link><guid isPermaLink="false"><![CDATA[https://www.myjobmag.co.ke/jobs/human-capital-business-partner-at-old-mutual-kenya]]></guid><pubDate>Fri, 18 Dec 2026 10:52:52 GMT</pubDate><description><![CDATA[Old Mutual Kenya is based in Nairobi.&nbsp;It offers savings.]]></description></item>
<item><title><![CDATA[Account Manager at Flexi-Personnel]]></title><link><![CDATA[https://www.myjobmag.co.ke/jobs/account-manager-at-flexi-personnel]]></link><guid isPermaLink="false"><![CDATA[https://www.myjobmag.co.ke/jobs/account-manager-at-flexi-personnel]]></guid><pubDate>Fri, 18 Dec 2026 10:28:30 GMT</pubDate><description><![CDATA[A HR company.]]></description></item>
</channel></rss>`;

  it("reads the whole feed once, keeps the postings that fit the search, and splits a title into the role and the employer", async () => {
    const requests = stubFetch(() => xml(feed));
    const page = await myjobmag.search({ ...EMPTY_QUERY, keywords: "partner", country: "ke" }, {}, null);
    expect(requests).toHaveLength(1);
    expect(requests[0].url.href).toBe("https://www.myjobmag.co.ke/jobsxml.xml");
    expect(page.postings).toHaveLength(1);
    expect(page.postings[0]).toMatchObject({
      source: "MYJOBMAG",
      title: "Human Capital Business Partner",
      company: "Old Mutual Kenya",
      place: "Kenya",
      postedAt: "2026-12-18T10:52:52.000Z",
      url: "https://www.myjobmag.co.ke/jobs/human-capital-business-partner-at-old-mutual-kenya",
      complete: false,
    });
    expect(page.postings[0].description).toBe("Old Mutual Kenya is based in Nairobi. It offers savings.");
  });

  it("is searched only for Kenya", () => {
    expect(builtInPortal("MYJOBMAG")).toMatchObject({ countries: ["ke"], kind: "feed" });
  });
});
