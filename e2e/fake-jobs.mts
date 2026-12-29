// A stand-in for the job sources (E14-9), started by playwright.config.ts.
// The app sends each source's requests to http://localhost:<port>/<source>
// (DOSSIER_JOBS_TEST_BASE_URL), and this answers in that source's own shape,
// so the adapters' real request and response handling runs end to end.

import { createServer, type IncomingMessage, type ServerResponse } from "node:http";

const port = Number(process.env.FAKE_JOBS_PORT ?? 3998);
/** The JSearch key the app is given in e2e/support.ts. */
const JSEARCH_KEY = "e2e-jsearch-key";
// Equal fixture dates keep shared score-cap ordering stable even if creating
// the three postings straddles a millisecond boundary.
const postedAt = new Date(Date.now() - 2 * 86_400_000).toISOString();

const job = (id: string, title: string, company: string, extra: Record<string, unknown> = {}) => ({
  job_id: id,
  job_title: title,
  employer_name: company,
  job_publisher: "LinkedIn",
  job_apply_link: `https://jobs.example/${id}`,
  apply_options: [{ publisher: "LinkedIn", apply_link: `https://jobs.example/${id}`, is_direct: false }],
  job_description: `${company} is hiring a ${title}.\n\nWhat you'll do\n- Design checkout flows\n- Work with research\n\nWhat we're looking for\n- 5+ years of product design\n- Strong prototyping skills in Figma`,
  job_is_remote: false,
  job_posted_at_datetime_utc: postedAt,
  job_location: "Rotterdam  •  via LinkedIn",
  job_country: "NL",
  ...extra,
});

const firstPage = [
  job("e2e-ledgerly", "Senior Product Designer, Payments", "Ledgerly", { job_min_salary: 75000, job_max_salary: 90000, job_salary_currency: "EUR", job_salary_period: "YEAR" }),
  job("e2e-harbour", "Product Designer, Logistics", "Harbour Freight", { job_publisher: "Indeed" }),
  job("e2e-tulip", "UX Designer", "Tulip Health", { job_is_remote: true, job_location: "Anywhere  •  via Indeed" }),
];
const secondPage = [job("e2e-canal", "Design Systems Designer", "Canal Software")];

function send(response: ServerResponse, status: number, body: unknown) {
  response.writeHead(status, { "content-type": "application/json" });
  response.end(JSON.stringify(body));
}

// Websites the app reads (safety checks, "Still open?"), which it reaches at /sites/<host>/<path>.
const SITES: Record<string, Record<string, string>> = {
  // An employer's own site, for "Check this employer" (hunt): robots.txt keeps hunt out of /careers.
  "portside.example": {
    "/robots.txt": "User-agent: hunt\nDisallow: /careers",
    "/": '<html><head><title>Portside: software for harbours</title><meta name="description" content="Planning tools for port operators."></head><body><p>Write to hello@portside.example</p></body></html>',
    "/about": "<h1>About</h1><p>Portside has built planning software for harbour operators in Rotterdam and Antwerp since 2016, with a team of forty.</p>",
    "/careers": "<p>jobs@portside.example</p>",
    "/jobs": "<p>Open roles, each with its own page.</p>",
  },
  // A job board's pages, for "Still open?" in the apply session (hunt): one posting is there, one is gone, one is off limits.
  "quayjobs.example": {
    "/robots.txt": "User-agent: hunt\nDisallow: /members",
    "/jobs/senior-product-designer": "<h1>Senior Product Designer</h1><p>We read every application. Apply below.</p>",
    "/members/senior-product-designer": "<h1>Senior Product Designer</h1>",
  },
};
/** The pages the app asked for, with its user agent, so a spec can check it was polite. */
const siteRequests: { url: string; userAgent: string }[] = [];

function sites(path: string, request: IncomingMessage, response: ServerResponse) {
  const [, host, ...rest] = path.split("/").slice(1);
  const page = `/${rest.join("/")}`;
  siteRequests.push({ url: `https://${host}${page}`, userAgent: String(request.headers["user-agent"] ?? "") });
  const body = SITES[host]?.[page];
  if (body === undefined) return response.writeHead(404, { "content-type": "text/html" }).end("<p>Not found</p>");
  response.writeHead(200, { "content-type": page === "/robots.txt" ? "text/plain" : "text/html; charset=utf-8" }).end(body);
}

/** How many JSearch searches were asked for, so a spec can tell a kept search came from the database. */
let searches = 0;
createServer((request, response) => {
  const url = new URL(request.url ?? "/", `http://localhost:${port}`);
  if (url.pathname === "/health") return send(response, 200, { ok: true });
  if (url.pathname === "/searches") return send(response, 200, { searches });
  if (url.pathname === "/site-requests") return send(response, 200, { requests: siteRequests });
  if (url.pathname.startsWith("/sites/")) return sites(url.pathname, request, response);
  // The public look-up of web address registrations (hunt): one address it knows, registered long ago.
  if (url.pathname.startsWith("/rdap/domain/")) {
    const known = url.pathname === "/rdap/domain/portside.example";
    return send(response, known ? 200 : 404, known ? { objectClassName: "domain", events: [{ eventAction: "registration", eventDate: "2016-04-02T09:00:00Z" }] } : { errorCode: 404 });
  }
  if (url.pathname === "/jsearch/search-v2") {
    if (request.headers["x-api-key"] !== JSEARCH_KEY) return send(response, 401, { status: "ERROR", error: { message: "Invalid API key" } });
    searches += 1;
    // Deterministic agent partial-failure coverage, never a real source call.
    if (/agent-source-failure/.test(url.searchParams.get("query") ?? "")) return send(response, 503, { status: "ERROR", error: { message: "Fixture unavailable" } });
    // "nothing" finds nothing; otherwise two pages, joined by a cursor.
    if (/nothing/i.test(url.searchParams.get("query") ?? "")) return send(response, 200, { status: "OK", data: { jobs: [], cursor: null } });
    const second = url.searchParams.get("cursor") === "PAGE-2";
    return send(response, 200, { status: "OK", request_id: "e2e", data: second ? { jobs: secondPage, cursor: null } : { jobs: firstPage, cursor: "PAGE-2" } });
  }

  if (url.pathname.startsWith("/adzuna/")) {
    return send(response, 200, { count: 1, results: [{ id: "e2e-adzuna", title: "Product Designer", description: "The start…", company: { display_name: "Ledgerly" }, location: { display_name: "Rotterdam" } }] });
  }

  if (url.pathname === "/freehire/api/v1/agent/jobs/search") {
    return send(response, 200, {
      data: [
        {
          public_slug: "e2e-ledgerly-designer",
          source: "greenhouse",
          title: "Senior Product Designer, Payments",
          company: "Ledgerly",
          location: "Rotterdam",
          url: "https://jobs.example/e2e-ledgerly",
          work_mode: "onsite",
          posted_at: new Date(Date.now() - 2 * 86_400_000).toISOString(),
          description: "Ledgerly is hiring a Senior Product Designer for its payments team.",
          enrichment: { salary_min: 75000, salary_max: 90000, salary_currency: "EUR", salary_period: "year" },
        },
      ],
      meta: { total: 1, limit: 20, offset: 0 },
    });
  }

  send(response, 404, { error: "not found" });
}).listen(port, "127.0.0.1", () => console.log(`Fake job sources on http://localhost:${port}`));
