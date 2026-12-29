import "server-only";

import { z } from "zod";

import { currentUserId } from "@/lib/current-user";
import { AiError, getAiProvider } from "@/lib/ai";
import { isAiUsable } from "@/lib/ai/config";
import { employerBrief } from "@/lib/ai/tasks";
import { loadTaskOptions } from "@/lib/ai/task-options";
import { companyKey } from "@/lib/dedupe";
import { baseDomain } from "@/lib/web/text";
import { logServerError, logServerWarning } from "@/lib/log";
import { prisma } from "@/lib/prisma";
import { getSitePage } from "@/lib/web/http";
import { robotsAllowed, robotsAnswered } from "@/lib/web/robots";
import { decodeEntities, domainOf, emailOnDomain, findEmails, htmlToText } from "@/lib/web/text";

import { employerSite, resembles } from "./employer-site";
import { domainRegisteredAt } from "./rdap";

// hunt: "Check this employer". Finds the employer's own website from what the
// posting gives, reads a few of its pages (politely: robots.txt first, one
// page at a time, and a site that refuses is left alone), and asks the public
// registry how long its web address has existed. With an AI model, a short
// brief from the posting and the site's text. It can't prove an employer is
// real: it gathers what there is to see. Kept for a month per employer.

const EMPLOYER_CHECK_VERSION = "hunt-employer@1";
const KEEP_MS = 30 * 24 * 60 * 60 * 1000;
const PAGE_TIMEOUT_MS = 8_000;
/** Younger than this, a web address is worth a warning. */
const NEW_DOMAIN_DAYS = 183;
const ESTABLISHED_DAYS = 2 * 365;
const DAY_MS = 24 * 60 * 60 * 1000;

const flagSchema = z.object({ code: z.string(), level: z.enum(["danger", "caution", "good"]), text: z.string() });

const employerFindingsSchema = z.object({
  company: z.string(),
  /** "https://acmerelief.org", or "" when the posting leads to no site of the employer's. */
  site: z.string(),
  from: z.enum(["email", "link", "posting"]).nullable(),
  /** ok: read. unreachable: it didn't answer. refused: it said no (403, 429, robots.txt). none: there was no site to read. */
  reached: z.enum(["ok", "unreachable", "refused", "none"]),
  /** The site's own words: its title, its description and the start of its About page. */
  title: z.string(),
  description: z.string(),
  about: z.string(),
  careers: z.boolean(),
  /** Addresses on the site's own domain. */
  emails: z.array(z.string()),
  /** When the web address was registered (ISO), or null when the registry doesn't say. */
  registeredAt: z.string().nullable(),
  flags: z.array(flagSchema),
  /** With an AI model: what the employer does and what gives pause. */
  brief: z.object({ summary: z.string(), concerns: z.array(z.string()), questions: z.array(z.string()) }).nullable(),
  checkedAt: z.string(),
});
export type EmployerFindings = z.infer<typeof employerFindingsSchema>;

type SiteReading = Pick<EmployerFindings, "reached" | "title" | "description" | "about" | "careers" | "emails"> & { text: string };

const NOTHING: SiteReading = { reached: "none", title: "", description: "", about: "", careers: false, emails: [], text: "" };

const tidy = (text: string, max: number) => {
  const line = decodeEntities(text).replace(/\s+/g, " ").trim();
  return line.length <= max ? line : `${line.slice(0, max - 1).trimEnd()}…`;
};

/** A page's title and its description, as the page gives them. */
export function pageHead(html: string): { title: string; description: string } {
  const title = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1] ?? "";
  const meta =
    /<meta[^>]+(?:name|property)\s*=\s*["'](?:description|og:description)["'][^>]*content\s*=\s*["']([^"']*)["']/i.exec(html)?.[1] ??
    /<meta[^>]+content\s*=\s*["']([^"']*)["'][^>]*(?:name|property)\s*=\s*["'](?:description|og:description)["']/i.exec(html)?.[1] ??
    "";
  return { title: tidy(title, 140), description: tidy(meta, 300) };
}

/** Where a link leads, as htmlToText writes it after the link's words: " (https://…)", " (/donate?x=1)". */
const LINK_TARGET = /\s*\((?:https?:\/\/|mailto:|tel:|[/?#])[^)\s]*\)/g;

/**
 * The first real paragraph of a page's text: what an About page opens with.
 * It has a sentence of eight words or more, so menus, buttons and lists of
 * links don't pass for one.
 */
export function firstParagraph(text: string): string {
  for (const line of text.split(/\n+/)) {
    const plain = line.replace(LINK_TARGET, "").replace(/\s+/g, " ").trim();
    if (plain.length < 80 || !/[.!?](?:\s|["”’)]|$)/.test(plain)) continue;
    // "Donate now. Volunteer. Shop." is a row of buttons: a paragraph has a sentence of some length.
    if (plain.split(/(?<=[.!?])\s+/).some((sentence) => sentence.split(" ").length >= 8)) return tidy(plain, 500);
  }
  return "";
}

/** One page of the site, or why not: robots.txt said no, the site refused, it didn't answer, or it led elsewhere. */
async function page(origin: string, path: string, domain: string): Promise<{ html: string } | "refused" | "missing" | "unreachable"> {
  const url = `${origin}${path}`;
  // robots.txt says no, or the site refused the question: left alone. No answer at all: it's down.
  if (!(await robotsAllowed(url))) return (await robotsAnswered(url)) ? "refused" : "unreachable";
  const answer = await getSitePage(url, { timeoutMs: PAGE_TIMEOUT_MS });
  if (!answer.ok) return answer.status === 403 || answer.status === 429 ? "refused" : answer.status ? "missing" : "unreachable";
  // A page that moved to another site isn't the employer's.
  const landed = domainOf(answer.url);
  if (landed !== domain && !landed.endsWith(`.${domain}`)) return "missing";
  return { html: answer.html };
}

/** Reads the employer's home page, then its About and careers pages: five requests at most, besides robots.txt. */
export async function readEmployerSite(site: string): Promise<SiteReading> {
  const domain = domainOf(site);
  if (!domain) return NOTHING;
  const origin = new URL(site).origin;

  const home = await page(origin, "/", domain);
  if (home === "refused") return { ...NOTHING, reached: "refused" };
  if (home === "unreachable" || home === "missing") return { ...NOTHING, reached: "unreachable" };
  const head = pageHead(home.html);
  const homeText = htmlToText(home.html);
  const emails = new Set(findEmails(homeText).filter((email) => emailOnDomain(email, domain)));
  let about = "";
  let aboutText = "";
  let careers = false;

  for (const path of ["/about", "/about-us"]) {
    const found = await page(origin, path, domain);
    if (found === "refused") return { reached: "ok", ...head, about, careers, emails: [...emails].slice(0, 5), text: homeText };
    if (typeof found === "string") continue;
    aboutText = htmlToText(found.html);
    about = firstParagraph(aboutText);
    break;
  }
  for (const path of ["/careers", "/jobs"]) {
    const found = await page(origin, path, domain);
    if (found === "refused") break;
    if (typeof found === "string") continue;
    careers = true;
    for (const email of findEmails(htmlToText(found.html))) if (emailOnDomain(email, domain)) emails.add(email);
    break;
  }
  return { reached: "ok", ...head, about: about || firstParagraph(homeText), careers, emails: [...emails].slice(0, 5), text: [homeText, aboutText].filter(Boolean).join("\n\n") };
}

const since = (date: Date, now: Date) => {
  const days = Math.max(0, Math.floor((now.getTime() - date.getTime()) / DAY_MS));
  return days < 14 ? `${days} ${days === 1 ? "day" : "days"}` : days < 60 ? `${Math.floor(days / 7)} weeks` : `${Math.floor(days / 30)} months`;
};

/** What the site and the registry say, as signs for or against. */
export function employerFlags(found: Pick<EmployerFindings, "company" | "site" | "from" | "reached" | "careers" | "registeredAt">, now: Date): EmployerFindings["flags"] {
  const flags: EmployerFindings["flags"] = [];
  const domain = domainOf(found.site);
  if (!domain) return flags;
  if (found.from === "email" && found.company && !resembles(found.company, domain)) {
    flags.push({ code: "other-domain", level: "caution", text: `The address to write to is at ${domain}, which isn't in the employer's name. It may be a recruiter: check who you're writing to` });
  }
  if (found.reached === "unreachable") flags.push({ code: "site-down", level: "caution", text: `${domain} doesn't answer. A real employer's website usually does` });
  if (found.registeredAt) {
    const registered = new Date(found.registeredAt);
    const days = (now.getTime() - registered.getTime()) / DAY_MS;
    if (days < NEW_DOMAIN_DAYS) flags.push({ code: "new-domain", level: "caution", text: `${domain} was registered only ${since(registered, now)} ago. Scam sites are often this new` });
    else if (days >= ESTABLISHED_DAYS) flags.push({ code: "old-domain", level: "good", text: `${domain} has been registered since ${registered.getUTCFullYear()}` });
  }
  if (found.reached === "ok" && found.careers) flags.push({ code: "careers-page", level: "good", text: `${domain} has a careers page: look for this job there` });
  return flags;
}

export type EmployerInput = { company: string; url: string; description: string };

/**
 * Looks the employer up now and keeps what it found. Never throws for what a
 * site or the registry does. `brief: false` leaves the AI model out, as the
 * job agent does: the user asks for the brief with a press.
 */
export async function checkEmployer({ company, url, description }: EmployerInput, now = new Date(), { brief: withBrief = true }: { brief?: boolean } = {}): Promise<EmployerFindings> {
  const where = employerSite({ company, url, description });
  const domain = where.site ? baseDomain(domainOf(where.site)) : "";
  const [reading, registered] = await Promise.all([where.site ? readEmployerSite(where.site) : Promise.resolve(NOTHING), domain ? domainRegisteredAt(domain) : Promise.resolve(null)]);
  const { text, ...site } = reading;
  const base = { company: company.trim(), site: where.site, from: where.from, ...site, registeredAt: registered?.toISOString() ?? null };

  let brief: EmployerFindings["brief"] = null;
  if (withBrief && text && (await isAiUsable())) {
    try {
      const [provider, options] = await Promise.all([getAiProvider(), loadTaskOptions()]);
      brief = (await employerBrief(provider, { company, posting: description, siteText: text }, options)).data;
    } catch (error) {
      // The rest stands without the brief; the log says why it's missing.
      if (error instanceof AiError) logServerWarning("employer brief", `left out: ${error.kind}${error.detail ? ` ${error.detail}` : ""}`);
      else logServerError("employer brief", error);
    }
  }

  const findings: EmployerFindings = { ...base, flags: employerFlags(base, now), brief, checkedAt: now.toISOString() };
  const key = companyKey(company);
  if (key) {
    const data = { findings, checkedWith: EMPLOYER_CHECK_VERSION, checkedAt: now };
    await prisma.employerCheck.upsert({ where: { userId_companyKey: { userId: await currentUserId(), companyKey: key } }, create: { companyKey: key, ...data }, update: data });
  }
  return findings;
}

const fresh = (row: { findings: unknown; checkedWith: string; checkedAt: Date }, now: Date): EmployerFindings | null => {
  if (row.checkedWith !== EMPLOYER_CHECK_VERSION || now.getTime() - row.checkedAt.getTime() > KEEP_MS) return null;
  return employerFindingsSchema.safeParse(row.findings).data ?? null;
};

/** What was found for this employer within the last month, or null. */
export async function loadEmployerCheck(company: string, now = new Date()): Promise<EmployerFindings | null> {
  const key = companyKey(company);
  if (!key) return null;
  const row = await prisma.employerCheck.findFirst({ where: { companyKey: key } });
  return row ? fresh(row, now) : null;
}

/** The same for several employers at once, by company key. */
export async function loadEmployerChecks(companies: readonly string[], now = new Date()): Promise<Map<string, EmployerFindings>> {
  const keys = [...new Set(companies.map(companyKey).filter(Boolean))];
  if (keys.length === 0) return new Map();
  const rows = await prisma.employerCheck.findMany({ where: { companyKey: { in: keys } } });
  return new Map(rows.flatMap((row) => {
    const findings = fresh(row, now);
    return findings ? [[row.companyKey, findings] as const] : [];
  }));
}

/** The last month's check, or a new one. */
export async function employerCheckFor(input: EmployerInput, now = new Date()): Promise<EmployerFindings> {
  return (await loadEmployerCheck(input.company, now)) ?? checkEmployer(input, now);
}
