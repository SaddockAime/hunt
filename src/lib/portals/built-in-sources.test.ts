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

describe("company boards: Greenhouse, Lever, Ashby and Workable", () => {
  const fields = (boards: string) => ({ boards });
  const rwanda = { ...EMPTY_QUERY, country: "rw" };

  it("each is off until switched on, starts with the boards it names (Lever with none), and asks each board once, with no key", async () => {
    const starts = Object.fromEntries(["GREENHOUSE", "LEVER", "ASHBY", "WORKABLE"].map((id) => [id, (builtInPortal(id)!.fields[0] as { default?: string[] }).default ?? []]));
    expect(starts).toEqual({
      GREENHOUSE: ["alu", "oneacrefund", "oneacrefundrwanda", "alxafrica", "givedirectly", "educate", "oafkenya"],
      LEVER: [],
      ASHBY: ["m-kopa", "talentsafari"],
      WORKABLE: ["laterite", "inkomoko"],
    });
    const requests = stubFetch(() => json({ jobs: [] }));
    await portalAdapter(builtInPortal("GREENHOUSE")!).search(rwanda, fields("alu\nalxafrica"), null);
    await portalAdapter(builtInPortal("ASHBY")!).search(rwanda, fields("talentsafari"), null);
    await portalAdapter(builtInPortal("WORKABLE")!).search(rwanda, fields("laterite"), null);
    stubFetch(() => json([]));
    await portalAdapter(builtInPortal("LEVER")!).search(rwanda, fields("palantir"), null);
    expect(requests.map(({ url }) => `${url.origin}${url.pathname}${url.search}`)).toEqual([
      "https://boards-api.greenhouse.io/v1/boards/alu/jobs?content=true",
      "https://boards-api.greenhouse.io/v1/boards/alxafrica/jobs?content=true",
      "https://api.ashbyhq.com/posting-api/job-board/talentsafari?includeCompensation=true",
      "https://apply.workable.com/api/v1/widget/accounts/laterite?details=true",
    ]);
    for (const { headers } of requests) expect(headers.get("authorization")).toBeNull();
  });

  it("Greenhouse: reads the whole posting, the company's name and where it is, and keeps what's open to Rwanda", async () => {
    stubFetch(() =>
      json({
        jobs: [
          { id: 8317522, title: "Associate Director, Centre for Health Innovation", absolute_url: "https://job-boards.greenhouse.io/alu/jobs/8317522", first_published: "2026-10-23T04:32:14-04:00", location: { name: "Rwanda" }, company_name: "ALU", content: "&lt;h3&gt;ABOUT ALU&lt;/h3&gt;\n&lt;p&gt;Higher education for a higher purpose.&lt;/p&gt;" },
          { id: 2, title: "Senior Manager, Operations (DRC)", absolute_url: "https://job-boards.greenhouse.io/givedirectly/jobs/2", first_published: "2026-09-04T07:32:05-04:00", location: { name: "Goma, DRC" }, company_name: "GiveDirectly", content: "" },
          { id: 3, title: "Manager, Business Performance", absolute_url: "https://job-boards.greenhouse.io/alu/jobs/3", first_published: "2026-09-04T06:22:45-04:00", location: { name: "Remote (Sub-Saharan Africa)" }, company_name: "ALU", content: "" },
          { id: 4, title: "Adjunct Curriculum Consultant", absolute_url: "https://job-boards.greenhouse.io/alu/jobs/4", first_published: "2026-09-29T04:03:43-04:00", location: { name: "Rwanda and Mauritius (Hybrid)" }, company_name: "ALU", content: "" },
        ],
      }),
    );
    const page = await portalAdapter(builtInPortal("GREENHOUSE")!).search(rwanda, fields("alu"), null);
    expect(page.postings.map((posting) => posting.title)).toEqual(["Associate Director, Centre for Health Innovation", "Manager, Business Performance", "Adjunct Curriculum Consultant"]);
    expect(page.postings[0]).toMatchObject({
      source: "GREENHOUSE",
      company: "ALU",
      place: "Rwanda",
      url: "https://job-boards.greenhouse.io/alu/jobs/8317522",
      postedAt: "2026-10-23T08:32:14.000Z",
      complete: true,
    });
    expect(page.postings[0].description).toBe("ABOUT ALU\n\nHigher education for a higher purpose.");
    expect(page.postings[1].remote).toBe(true);
  });

  it("Greenhouse: keeps the board's own link to apply on when the posting's page is the company's careers site", async () => {
    stubFetch(() =>
      json({
        jobs: [{ id: 7805425003, title: "Software Engineer", absolute_url: "https://www.zipline.com/open-roles/7805425003?gh_jid=7805425003", location: { name: "Rwanda" }, company_name: "Zipline", content: "" }],
      }),
    );
    const page = await portalAdapter(builtInPortal("GREENHOUSE")!).search(rwanda, fields("flyzipline"), null);
    expect(page.postings[0]).toMatchObject({
      url: "https://www.zipline.com/open-roles/7805425003?gh_jid=7805425003",
      applyUrl: "https://job-boards.greenhouse.io/flyzipline/jobs/7805425003",
    });
  });

  it("Ashby: reads the main place and the others, and drops a job with places that aren't Rwanda's", async () => {
    const job = (id: string, location: string, others: string[]) => ({
      id,
      title: `Role ${id}`,
      location,
      secondaryLocations: others.map((place) => ({ location: place })),
      publishedAt: "2026-11-12T13:56:09.770+00:00",
      isRemote: true,
      jobUrl: `https://jobs.ashbyhq.com/talentsafari/${id}`,
      descriptionPlain: "About the company",
      compensation: { scrapeableCompensationSalarySummary: null },
    });
    stubFetch(() => json({ jobs: [job("a", "Kigali", ["Nairobi"]), job("b", "Nairobi", ["Cape Town", "Lagos", "Kampala"]), job("c", "Ondo State", [])] }));
    const page = await portalAdapter(builtInPortal("ASHBY")!).search(rwanda, fields("talentsafari"), null);
    expect(page.postings).toHaveLength(1);
    expect(page.postings[0]).toMatchObject({ source: "ASHBY", company: "Talentsafari", place: "Kigali; Nairobi", remote: true, url: "https://jobs.ashbyhq.com/talentsafari/a", complete: true });
  });

  it("Lever: reads every place, whether it's remote, and the whole posting", async () => {
    stubFetch(() =>
      json([
        {
          id: "6ed7",
          text: "Programme Officer",
          hostedUrl: "https://jobs.lever.co/acme/6ed7",
          createdAt: 1786469891368,
          workplaceType: "remote",
          categories: { location: "Kigali, Rwanda", allLocations: ["Kigali, Rwanda", "Nairobi, Kenya"] },
          descriptionPlain: "Opening and body.",
          lists: [{ text: "You will", content: "<li>Plan</li><li>Report</li>" }],
          additionalPlain: "Equal opportunity.",
        },
      ]),
    );
    const page = await portalAdapter(builtInPortal("LEVER")!).search(rwanda, fields("acme"), null);
    expect(page.postings[0]).toMatchObject({ source: "LEVER", title: "Programme Officer", company: "Acme", place: "Kigali, Rwanda; Nairobi, Kenya", remote: true, complete: true });
    expect(page.postings[0].description).toContain("Opening and body.");
    expect(page.postings[0].description).toContain("Equal opportunity.");
  });

  it("Workable: reads the city and country, and keeps a job listed once for several cities once", async () => {
    const job = (shortcode: string, title: string, city: string, country: string) => ({
      title,
      shortcode,
      url: `https://apply.workable.com/j/${shortcode}`,
      published_on: "2026-12-07",
      country,
      city,
      telecommuting: false,
      description: "<p>About <strong>us</strong></p>",
    });
    stubFetch(() =>
      json({
        name: "Inkomoko",
        jobs: [job("E997", "Business Development Advisors", "Ouadai", "Chad"), job("E997", "Business Development Advisors", "N'Djamena", "Chad"), job("B298", "Partnerships and Advocacy Manager- Rwanda", "Kigali", "Rwanda")],
      }),
    );
    const all = await portalAdapter(builtInPortal("WORKABLE")!).search(EMPTY_QUERY, fields("inkomoko"), null);
    expect(all.postings.map((posting) => posting.externalId)).toEqual(["E997", "B298"]);
    stubFetch(() => json({ name: "Inkomoko", jobs: [job("E997", "Business Development Advisors", "Ouadai", "Chad"), job("B298", "Partnerships and Advocacy Manager- Rwanda", "Kigali", "Rwanda")] }));
    const page = await portalAdapter(builtInPortal("WORKABLE")!).search(rwanda, fields("inkomoko"), null);
    expect(page.postings).toHaveLength(1);
    expect(page.postings[0]).toMatchObject({ source: "WORKABLE", company: "Inkomoko", place: "Kigali, Rwanda", remote: false, postedAt: "2026-12-07T00:00:00.000Z", url: "https://apply.workable.com/j/B298", complete: true });
    expect(page.postings[0].description).toBe("About us");
  });

  it("says which board couldn't be read and shows the others", async () => {
    stubFetch(({ url }) => (url.pathname.endsWith("/nope/jobs") ? json({ message: "not found" }, { status: 404 }) : json({ jobs: [] })));
    const page = await portalAdapter(builtInPortal("GREENHOUSE")!).search(rwanda, fields("alu\nnope"), null);
    expect(page.note).toBe("Couldn't read nope.");
  });
});

describe("company boards at each company's own address: Recruitee, Teamtailor and BambooHR", () => {
  const fields = (boards: string) => ({ boards });
  const rwanda = { ...EMPTY_QUERY, country: "rw" };

  it("Recruitee: reads each board's offers, whole, with pay and the board's own form to apply on", async () => {
    const requests = stubFetch(() =>
      json({
        offers: [
          {
            id: 2859976,
            slug: "data-analyst",
            title: "Data Analyst",
            careers_url: "https://jobs.acme.example/o/data-analyst",
            company_name: "Acme",
            location: "Kigali, Rwanda",
            remote: false,
            published_at: "2026-12-08 09:00:31 UTC",
            close_at: "2027-01-15",
            salary: { min: "1000", max: "2000", currency: "USD", period: "month" },
            description: "<p>Analyse data.</p>",
            requirements: "<p>SQL.</p>",
          },
          { id: 2, slug: "sales-lead", title: "Sales Lead", careers_url: "https://jobs.acme.example/o/sales-lead", location: "Utrecht, Netherlands", description: "" },
        ],
      }),
    );
    const page = await portalAdapter(builtInPortal("RECRUITEE")!).search(rwanda, fields("acme"), null);
    expect(requests.map(({ url }) => url.href)).toEqual(["https://acme.recruitee.com/api/offers/"]);
    expect(page.postings).toHaveLength(1);
    expect(page.postings[0]).toMatchObject({
      source: "RECRUITEE",
      externalId: "2859976",
      title: "Data Analyst",
      company: "Acme",
      place: "Kigali, Rwanda",
      url: "https://jobs.acme.example/o/data-analyst",
      applyUrl: "https://acme.recruitee.com/o/data-analyst/c/new",
      postedAt: "2026-12-08T09:00:31.000Z",
      closesAt: "2027-01-15",
      description: "Analyse data.\n\nSQL.",
      complete: true,
    });
    expect(page.postings[0].salary).toMatch(/^USD 1,000–2,000/);
  });

  it("Teamtailor: reads each career site's feed, with its places, and the site's own form to apply on", async () => {
    const requests = stubFetch(() =>
      xml(`<?xml version="1.0"?><rss version="2.0" xmlns:tt="https://teamtailor.com/locations"><channel><item>
        <title>Field Engineer</title><description>&lt;p&gt;Fix things.&lt;/p&gt;</description>
        <pubDate>Fri, 18 Dec 2026 10:07:01 +0100</pubDate><link>https://careers.acme.example/jobs/8909987-field-engineer</link>
        <remoteStatus>none</remoteStatus><guid>7bb98116-ac13-4759-8aae-a83fa0459006</guid>
        <tt:locations><tt:location><tt:name>Kigali office</tt:name><tt:city>Kigali</tt:city><tt:country>Rwanda</tt:country></tt:location></tt:locations>
      </item></channel></rss>`),
    );
    const page = await portalAdapter(builtInPortal("TEAMTAILOR")!).search(rwanda, fields("acme-energy"), null);
    expect(requests.map(({ url }) => url.href)).toEqual(["https://acme-energy.teamtailor.com/jobs.rss"]);
    expect(page.postings[0]).toMatchObject({
      externalId: "7bb98116-ac13-4759-8aae-a83fa0459006",
      title: "Field Engineer",
      company: "Acme Energy",
      place: "Kigali, Rwanda",
      remote: false,
      url: "https://careers.acme.example/jobs/8909987-field-engineer",
      applyUrl: "https://acme-energy.teamtailor.com/jobs/8909987-field-engineer/applications/new",
      postedAt: "2026-12-18T09:07:01.000Z",
      description: "Fix things.",
    });
  });

  it("BambooHR: reads each board's list, and a posting's whole text from its details when it's opened", async () => {
    const requests = stubFetch(({ url }) =>
      url.pathname.endsWith("/detail")
        ? json({ result: { jobOpening: { jobOpeningName: "Support Engineer", description: "<p>Keep payments running.</p>" } } })
        : json({ meta: { totalCount: 1 }, result: [{ id: "305", jobOpeningName: "Support Engineer", location: { city: "Kigali", state: "Kigali" }, atsLocation: { country: "Rwanda" }, locationType: "2" }] }),
    );
    const bamboo = portalAdapter(builtInPortal("BAMBOOHR")!);
    const page = await bamboo.search(rwanda, fields("cellulant"), null);
    expect(page.postings[0]).toMatchObject({
      externalId: "cellulant/305",
      title: "Support Engineer",
      company: "Cellulant",
      place: "Kigali, Kigali, Rwanda",
      remote: false,
      url: "https://cellulant.bamboohr.com/careers/305",
      complete: false,
    });
    expect(await bamboo.details(page.postings[0], fields("cellulant"))).toBe("Keep payments running.");
    expect(requests.map(({ url }) => url.href)).toEqual(["https://cellulant.bamboohr.com/careers/list", "https://cellulant.bamboohr.com/careers/305/detail"]);
  });

  it("starts BambooHR with boards that hire in Africa, and Recruitee and Teamtailor empty", () => {
    const start = (id: string) => builtInPortal(id)!.fields.find((field) => field.name === "boards");
    expect(start("BAMBOOHR")).toMatchObject({ default: ["cellulant", "busara", "akros"] });
    expect(start("RECRUITEE")).toMatchObject({ default: [] });
    expect(start("TEAMTAILOR")).toMatchObject({ default: [] });
  });
});
