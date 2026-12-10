import { companyKey, isBoardLink } from "@/lib/dedupe";
import { FREEMAIL } from "@/lib/free-mail";
import { baseDomain } from "@/lib/google/matching";
import { companySite, domainOf, findEmails } from "@/lib/startups/text";

// hunt: where an employer's own website is, as far as a posting says. Pure:
// nothing is fetched and nothing is guessed. A posting's link is often the
// job board's page, so a link only counts when its address looks like the
// employer's name; an address to write to counts as it is, since that's who
// the application goes to.

export type EmployerSite = {
  /** "https://acmerelief.org", or "" when the posting doesn't lead to one. */
  site: string;
  /** What said so: an address to write to, a link in the text, or the posting's own link. */
  from: "email" | "link" | "posting" | null;
};

const LINK = /https?:\/\/[^\s)<>"']*[^\s)<>"'.,;:!?]/gi;
/** Words a name and an address share by chance. */
const COMMON = new Set(["the", "and", "group", "international", "global", "company", "services", "solutions", "consulting", "foundation", "africa", "rwanda", "jobs", "careers"]);

/** Job sites that list other organisations' jobs, by the first part of their address: never an employer's own site here. */
const JOB_SITES = new Set([
  "reliefweb", "weworkremotely", "himalayas", "remotive", "jobicy", "remoteok", "workingnomads", "unjobs", "devex", "impactpool", "jobinrwanda",
  "brightermonday", "myjobmag", "fuzu", "jobberman", "ngojobsinafrica", "careerjet", "jobwebrwanda", "umurimo", "idealist", "remote",
]);

/** Words left out of an organisation's initials. */
const SMALL = new Set(["of", "the", "and", "for", "in", "on", "de", "du", "des", "la", "le", "les", "et", "pour", "y", "van", "der", "und"]);

/** Whether a web address looks like the employer's name: "Acme Relief" and acmerelief.org, "UNICEF Rwanda" and unicef.org. */
export function resembles(company: string, domain: string): boolean {
  const label = baseDomain(domain).split(".")[0]?.replace(/[^a-z0-9]/g, "") ?? "";
  const words = companyKey(company).split(" ").filter(Boolean);
  if (words.length === 0 || JOB_SITES.has(label)) return false;
  // Its initials, small words left out: "Bank of Kigali" and bk.rw, "International Rescue Committee" and irc.org.
  const telling = words.filter((word) => !SMALL.has(word));
  if (telling.length >= 2 && label.length >= 2 && telling.map((word) => word[0]).join("") === label) return true;
  if (label.length < 3) return false;
  const joined = words.join("");
  const initials = words.map((word) => word[0]).join("");
  return (
    joined === label ||
    joined.startsWith(label) ||
    label.startsWith(joined) ||
    (initials.length >= 3 && initials === label) ||
    // One telling word that makes up most of the address: "zipline" in flyzipline.com.
    words.some((word) => word.length >= 4 && !COMMON.has(word) && label.includes(word) && word.length >= label.length * 0.6)
  );
}

const originOf = (domain: string) => `https://${baseDomain(domain)}`;

/** The employer's own site, from what the posting gives. */
export function employerSite({ company, url, description }: { company: string; url: string; description: string }): EmployerSite {
  // An address to write to that isn't free mail: the application goes there, whoever it is.
  const address = findEmails(description).find((email) => !FREEMAIL.has(email.split("@")[1] ?? "") && !FREEMAIL.has(baseDomain(email.split("@")[1] ?? "")));
  if (address) return { site: originOf(address.split("@")[1]), from: "email" };

  const named = (link: string) => {
    const domain = domainOf(link);
    return Boolean(domain) && !isBoardLink(link) && companySite(link) !== "" && resembles(company, domain);
  };
  const inText = (description.match(LINK) ?? []).find(named);
  if (inText) return { site: originOf(domainOf(inText)), from: "link" };
  if (url && named(url)) return { site: originOf(domainOf(url)), from: "posting" };
  return { site: "", from: null };
}
