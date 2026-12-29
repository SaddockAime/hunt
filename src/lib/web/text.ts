// Reading web text: HTML from posts and pages to plain text, the email
// addresses they publish, and a site's domain. Addresses written to hide them
// from robots ("jane at acme dot com") are left alone: the person chose not to
// have them read by a program.

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", hellip: "…", mdash: "—", ndash: "–", rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“" };

/** Decodes HTML entities: named, decimal and hex. */
export function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, code: string) => {
    if (code[0] === "#") {
      const value = code[1].toLowerCase() === "x" ? Number.parseInt(code.slice(2), 16) : Number.parseInt(code.slice(1), 10);
      return Number.isFinite(value) && value > 0 && value < 0x110000 ? String.fromCodePoint(value) : whole;
    }
    return ENTITIES[code.toLowerCase()] ?? whole;
  });
}

/** HTML as plain text, with paragraphs and line breaks kept, and links written as their address. */
export function htmlToText(html: string): string {
  return decodeEntities(
    html
      .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
      .replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ")
      .replace(/<a\s[^>]*href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/gi, (_, href: string, label: string) => {
        const url = decodeEntities(href);
        const text = label.replace(/<[^<>]+>/g, "").trim();
        return text && decodeEntities(text) !== url ? `${text} (${url})` : url;
      })
      .replace(/<\s*(p|br|li|div|h\d)[^>]*>/gi, "\n")
      .replace(/<[^<>]+>/g, ""),
  )
    .replace(/[ \t ]+/g, " ")
    // The line above left single spaces only.
    .replace(/ ?\n ?/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

// At most 64 characters before the @ and 253 after (RFC 5321), which also keeps long text quick to search.
const EMAIL = /[a-z0-9._%+-]{1,64}@[a-z0-9.-]{1,253}\.[a-z]{2,24}/gi;
/** Addresses that are never someone to write to about a job: images, tracking, examples, support and legal desks. */
const NOT_A_CONTACT =
  /\.(png|jpe?g|gif|svg|webp|css|js)$|@(example|sentry|wixpress|sentry-next|domain|email)\.|^(no-?reply|donotreply|mailer-daemon|privacy|dpo|gdpr|datenschutz|abuse|legal|security|dmca|unsubscribe|support|help|billing|invoices?|accounts?|sales|press|media|partners?|marketing)@/i;

/** The email addresses written out in some text, once each, lower case. Hidden ones ("jane at acme dot com") aren't read. */
export function findEmails(text: string): string[] {
  const found = new Set<string>();
  for (const match of text.matchAll(EMAIL)) {
    const email = match[0].toLowerCase();
    if (!NOT_A_CONTACT.test(email)) found.add(email);
  }
  return [...found];
}

/** The site's domain without "www.", e.g. "acme.com"; "" for something that isn't a web address. */
export function domainOf(url: string): string {
  try {
    const { hostname, protocol } = new URL(url);
    return protocol === "http:" || protocol === "https:" ? hostname.replace(/^www\./i, "").toLowerCase() : "";
  } catch {
    return "";
  }
}

/** Whether an address belongs to the site: its domain or a subdomain of it. */
export function emailOnDomain(email: string, domain: string): boolean {
  const host = email.split("@")[1] ?? "";
  return Boolean(domain) && (host === domain || host.endsWith(`.${domain}`));
}

/** Sites that host other companies' jobs or pages: a link there doesn't say where the company's own site is. */
const HOSTING =
  /(^|\.)(ycombinator\.com|greenhouse\.io|lever\.co|ashbyhq\.com|workable\.com|bamboohr\.com|recruitee\.com|personio\.(de|com)|smartrecruiters\.com|jobvite\.com|breezy\.hr|teamtailor\.com|rippling\.com|wellfound\.com|angel\.co|linkedin\.com|github\.com|gitlab\.com|notion\.(so|site)|google\.com|forms\.gle|typeform\.com|bit\.ly|t\.co|youtube\.com|twitter\.com|x\.com|medium\.com|substack\.com)$/i;

/** A company's own site ("https://acme.com") from a link it gave, or "" when the link is to a job board or another host. */
export function companySite(url: string): string {
  const domain = domainOf(url);
  if (!domain || HOSTING.test(domain)) return "";
  return new URL(url).origin;
}

/** The first web address in some text, without the punctuation of the sentence it ends. */
export function firstLink(text: string): string {
  return /https?:\/\/[^\s)<>"']*[^\s)<>"'.,;:!?]/i.exec(text)?.[0] ?? "";
}

/** A short line from a longer text: its first line, cut at `max` characters. */
export function firstLine(text: string, max = 220): string {
  const line = text.split("\n").find((entry) => entry.trim()) ?? "";
  return line.length <= max ? line.trim() : `${line.slice(0, max - 1).trimEnd()}…`;
}

const LEFT_OUT = "[address left out]";

/**
 * Text with every email address taken out, written out or hidden ("jane at
 * acme dot com", "jane [at] acme [dot] com"), for what's handed to the AI:
 * addresses stay in Dossier.
 */
export function withoutAddresses(text: string): string {
  return text
    .replace(/mailto:[^\s)"'>]+/gi, LEFT_OUT)
    .replace(/[a-z0-9._%+-]{1,64}\s*[[({<]\s*at\s*[\])}>]\s*[a-z0-9-]+(?:\s*(?:[[({<]\s*dot\s*[\])}>]|\.)\s*[a-z0-9-]+)+/gi, LEFT_OUT)
    .replace(/\b[a-z0-9._%+-]{1,64}\s+at\s+[a-z0-9-]+(?:\s+dot\s+[a-z0-9-]+)+\b/gi, LEFT_OUT)
    .replace(/[a-z0-9._%+-]{1,64}\s*@\s*[a-z0-9-]+(?:\s*\.\s*[a-z0-9-]+)*\.[a-z]{2,24}\b/gi, LEFT_OUT);
}

/** "jobs.northwind.example" → "northwind.example": the part a company owns. */
export function baseDomain(domain: string): string {
  const parts = domain.toLowerCase().split(".").filter(Boolean);
  // co.uk, com.au and the like keep three labels.
  const keep = parts.length >= 3 && /^(co|com|org|net|ac|gov)$/.test(parts[parts.length - 2]) ? 3 : 2;
  return parts.slice(-keep).join(".");
}
