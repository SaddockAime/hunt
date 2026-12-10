import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { MockProvider } from "@/lib/ai/providers/mock";
import { createTestClient, resetDatabase } from "@/test/db";

import { checkEmployer, employerCheckFor, employerFlags, firstParagraph, loadEmployerCheck, loadEmployerChecks, pageHead, readEmployerSite } from "./employer";

vi.mock("server-only", () => ({}));
const db = vi.hoisted(() => ({ client: undefined as ReturnType<typeof createTestClient> | undefined }));
vi.mock("@/lib/prisma", async () => {
  const { createTestClient } = await import("@/test/db");
  db.client = createTestClient();
  return { prisma: db.client };
});

type Page = { ok: true; html: string; url: string } | { ok: false; error: string; status?: number };
const fake = vi.hoisted(() => ({ pages: {} as Record<string, Page>, disallowed: [] as string[], down: false, asked: [] as string[], registered: null as Date | null, registry: [] as string[], ai: false, prompts: [] as string[] }));
vi.mock("@/lib/startups/http", () => ({
  getSitePage: async (url: string) => {
    fake.asked.push(url);
    return fake.pages[url] ?? { ok: false, error: "missing", status: 404 };
  },
}));
vi.mock("@/lib/startups/robots", () => ({ robotsAllowed: async (url: string) => !fake.down && !fake.disallowed.includes(url), robotsAnswered: async () => !fake.down }));
vi.mock("./rdap", () => ({
  domainRegisteredAt: async (domain: string) => {
    fake.registry.push(domain);
    return fake.registered;
  },
}));
vi.mock("@/lib/ai/config", () => ({ isAiUsable: async () => fake.ai }));
vi.mock("@/lib/ai/task-options", () => ({ loadTaskOptions: async () => ({ strict: true, creativity: "FAITHFUL" }) }));
vi.mock("@/lib/ai", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/ai")>()),
  getAiProvider: async () =>
    new MockProvider({
      reply: (call) => {
        fake.prompts.push(call.messages.map((message) => message.content).join("\n"));
        return JSON.stringify({ summary: "Acme Relief runs health programmes in Rwanda.", concerns: [], questions: ["Who would I report to?"] });
      },
    }),
}));

const prisma = () => db.client!;
const now = new Date("2026-12-10T12:00:00Z");
const ABOUT = "Acme Relief is a non-profit that has run community health programmes in Rwanda and Burundi since 2009, with offices in Kigali and Bujumbura.";
const page = (url: string, html: string): Page => ({ ok: true, html, url });
const site = () => ({
  "https://acmerelief.org/": page("https://acmerelief.org/", `<html><head><title>Acme Relief &amp; partners</title><meta name="description" content="Community health in the Great Lakes."></head><body><p>Write to info@acmerelief.org</p></body></html>`),
  "https://acmerelief.org/about": page("https://acmerelief.org/about", `<body><h1>About</h1><p>${ABOUT}</p></body>`),
  "https://acmerelief.org/careers": page("https://acmerelief.org/careers", `<body><p>Open roles. Apply: jobs@acmerelief.org or x@other.org</p></body>`),
});
const posting = { company: "Acme Relief", url: "https://reliefweb.int/job/1", description: "We are hiring. Send your CV to jobs@acmerelief.org." };

beforeEach(async () => {
  await resetDatabase(prisma());
  Object.assign(fake, { pages: site(), disallowed: [], down: false, asked: [], registered: new Date("2014-03-05T00:00:00Z"), registry: [], ai: false, prompts: [] });
});
afterEach(() => vi.restoreAllMocks());
afterAll(() => prisma().$disconnect());

describe("reading a page (hunt)", () => {
  it("takes the title and description as the page gives them", () => {
    expect(pageHead(`<title>\n Acme &amp; Co </title><meta content="What we do" property="og:description">`)).toEqual({ title: "Acme & Co", description: "What we do" });
    expect(pageHead("<p>nothing</p>")).toEqual({ title: "", description: "" });
  });

  it("takes the first real paragraph, not a menu", () => {
    expect(firstParagraph(`Home\nAbout\nContact\n${ABOUT}\nMore`)).toBe(ABOUT);
    expect(firstParagraph("Home\nAbout")).toBe("");
    // Menus and buttons aren't one, however long their links are; and a link's address isn't part of the text.
    expect(firstParagraph(`Give Monthly (?form=donate&ms=ws_resq_top_nav_btn_fy27_q1_mmus_oct&recurring=monthly)\nDonate now. Volunteer. Shop. Contact us. Press room. Careers. Annual report. Our offices.\n${ABOUT.replace("Rwanda", "Rwanda (https://acmerelief.org/rwanda)")}`)).toBe(ABOUT);
  });
});

describe("readEmployerSite (hunt)", () => {
  it("reads the home, About and careers pages, one at a time, and keeps only the site's own addresses", async () => {
    expect(await readEmployerSite("https://acmerelief.org")).toMatchObject({
      reached: "ok",
      title: "Acme Relief & partners",
      description: "Community health in the Great Lakes.",
      about: ABOUT,
      careers: true,
      emails: ["info@acmerelief.org", "jobs@acmerelief.org"],
    });
    expect(fake.asked).toEqual(["https://acmerelief.org/", "https://acmerelief.org/about", "https://acmerelief.org/careers"]);
  });

  it("leaves a site alone that refuses, by robots.txt or by its answer", async () => {
    fake.disallowed = ["https://acmerelief.org/"];
    expect((await readEmployerSite("https://acmerelief.org")).reached).toBe("refused");
    expect(fake.asked).toEqual([]);

    fake.disallowed = [];
    fake.pages["https://acmerelief.org/"] = { ok: false, error: "no", status: 429 };
    expect((await readEmployerSite("https://acmerelief.org")).reached).toBe("refused");
    expect(fake.asked).toEqual(["https://acmerelief.org/"]);
  });

  it("says a site that doesn't answer, or leads elsewhere, couldn't be reached", async () => {
    fake.pages["https://acmerelief.org/"] = { ok: false, error: "timeout" };
    expect((await readEmployerSite("https://acmerelief.org")).reached).toBe("unreachable");
    fake.pages["https://acmerelief.org/"] = page("https://parked-domains.example/", "<title>For sale</title>");
    expect((await readEmployerSite("https://acmerelief.org")).reached).toBe("unreachable");
    // Not even its robots.txt answers (a web address that doesn't exist): down, not a refusal.
    fake.down = true;
    fake.asked = [];
    expect((await readEmployerSite("https://acmerelief.org")).reached).toBe("unreachable");
    expect(fake.asked).toEqual([]);
  });

  it("stops asking once a later page is refused, keeping what it has", async () => {
    fake.pages["https://acmerelief.org/about"] = { ok: false, error: "no", status: 403 };
    expect(await readEmployerSite("https://acmerelief.org")).toMatchObject({ reached: "ok", title: "Acme Relief & partners", careers: false });
    expect(fake.asked).toEqual(["https://acmerelief.org/", "https://acmerelief.org/about"]);
  });
});

describe("employerFlags (hunt)", () => {
  const found = { company: "Acme Relief", site: "https://acmerelief.org", from: "email" as const, reached: "ok" as const, careers: true, registeredAt: "2014-03-05T00:00:00.000Z" };

  it("counts an old address and a careers page in its favour", () => {
    expect(employerFlags(found, now).map((flag) => [flag.code, flag.level])).toEqual([["old-domain", "good"], ["careers-page", "good"]]);
  });

  it("warns about a new address, a site that's down, and an address in someone else's name", () => {
    expect(employerFlags({ ...found, registeredAt: "2026-11-01T00:00:00.000Z", reached: "unreachable", careers: false }, now)).toEqual([
      { code: "site-down", level: "caution", text: "acmerelief.org doesn't answer. A real employer's website usually does" },
      { code: "new-domain", level: "caution", text: "acmerelief.org was registered only 5 weeks ago. Scam sites are often this new" },
    ]);
    expect(employerFlags({ ...found, site: "https://talentfirm.co.ke", registeredAt: null, careers: false }, now).map((flag) => flag.code)).toEqual(["other-domain"]);
  });

  it("says nothing without a site, or when the registry doesn't know", () => {
    expect(employerFlags({ ...found, site: "", from: null, reached: "none", careers: false, registeredAt: null }, now)).toEqual([]);
    expect(employerFlags({ ...found, careers: false, registeredAt: null }, now)).toEqual([]);
  });
});

describe("checkEmployer (hunt)", () => {
  it("finds the site from the posting, reads it, asks the registry for the domain alone, and keeps it a month", async () => {
    const findings = await checkEmployer(posting, now);
    expect(findings).toMatchObject({ company: "Acme Relief", site: "https://acmerelief.org", from: "email", reached: "ok", careers: true, registeredAt: "2014-03-05T00:00:00.000Z", brief: null });
    expect(findings.flags.map((flag) => flag.code)).toEqual(["old-domain", "careers-page"]);
    expect(fake.registry).toEqual(["acmerelief.org"]);

    expect(await loadEmployerCheck("ACME Relief Ltd", new Date(now.getTime() + 29 * 24 * 60 * 60 * 1000))).toEqual(findings);
    expect(await loadEmployerCheck("Acme Relief", new Date(now.getTime() + 31 * 24 * 60 * 60 * 1000))).toBeNull();
    expect(await loadEmployerCheck("Someone Else", now)).toBeNull();
    expect([...(await loadEmployerChecks(["Acme Relief", "Someone Else", ""], now)).keys()]).toEqual(["acme relief"]);

    // Within the month, nothing is asked again.
    fake.asked = [];
    expect(await employerCheckFor(posting, now)).toEqual(findings);
    expect(fake.asked).toEqual([]);
  });

  it("asks nobody when the posting leads to no site of the employer's", async () => {
    const findings = await checkEmployer({ ...posting, description: "We are hiring. Send your CV to acme.relief@gmail.com." }, now);
    expect(findings).toMatchObject({ site: "", from: null, reached: "none", registeredAt: null, flags: [] });
    expect(fake.asked).toEqual([]);
    expect(fake.registry).toEqual([]);
  });

  it("adds a brief with an AI model, from the posting without its addresses and the site's text", async () => {
    fake.ai = true;
    const findings = await checkEmployer(posting, now);
    expect(findings.brief).toEqual({ summary: "Acme Relief runs health programmes in Rwanda.", concerns: [], questions: ["Who would I report to?"] });
    expect(fake.prompts).toHaveLength(1);
    expect(fake.prompts[0]).toContain(ABOUT);
    expect(fake.prompts[0]).not.toContain("jobs@acmerelief.org.");
    expect(fake.prompts[0]).toMatch(/<posting>[\s\S]*<\/posting>/);
  });

  it("keeps nothing for a posting that names no employer", async () => {
    await checkEmployer({ ...posting, company: "" }, now);
    expect(await prisma().employerCheck.count()).toBe(0);
  });
});
