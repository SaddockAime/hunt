import { findEmails } from "@/lib/startups/text";
import { webHref } from "@/lib/web-link";

const link = (value: string): string => webHref(value) ?? "";

// hunt: how a posting asks for applications, so Ready to send and the apply
// session can lead with the right way: an email to an address, or the
// employer's own site. Worked out from what's there; nothing is fetched or
// sent. What the user says (Application.applyWay, applyEmail) and what a job
// source gave (applyUrl) win over the text.

export type ApplyWay = "EMAIL" | "SITE" | "UNKNOWN";

export type ApplyHow = {
  way: ApplyWay;
  /** Where to send it, when the way is EMAIL; empty otherwise. */
  email: string;
  /** Where to apply, when the way is SITE or unknown: the source's own link, else the posting's. Empty without either. */
  url: string;
  /** True when the user chose the way, or a job source named it; false when it's a guess from the text. */
  said: boolean;
};

export type ApplyInput = {
  postingText: string;
  postingUrl: string;
  /** Application.applyUrl: the employer's page, when a job source gave one. */
  applyUrl?: string;
  /** Application.applyWay: what the user chose, or null. */
  applyWay?: "EMAIL" | "SITE" | null;
  /** Application.applyEmail: an address the user typed. */
  applyEmail?: string;
};

/** Words that say an address is where applications go: "send your CV to", "apply by email at", "applications to". */
const SEND_TO = /\b(send|email|e-?mail|mail|submit|forward|address|direct|post)\b|\bapply\b[^.\n]{0,40}\b(to|at|via|through|by e-?mail)\b|\bapplications?\b[^.\n]{0,30}\b(to|at)\b|\b(cv|resume|r[ée]sum[ée]|cover letter|letter of application)\b/i;
/** Words that say to apply on a website: "apply online", "apply on our careers page", "click apply". */
const ONLINE = /\bapply\b[^.\n]{0,40}\b(online|on (our|the|their)|via (our|the|their)|through (our|the|their)|here|now|using the link|at the link)\b|\bapplication (portal|form|link|page)\b|\bclick (the )?(apply|link)\b|\bonline application\b/i;

/** The first address in the text with words around it that say to send an application there; "" when there's none. */
export function applicationEmailIn(text: string): string {
  for (const email of findEmails(text)) {
    // Where it's written, with the words around it.
    const at = text.toLowerCase().indexOf(email);
    if (at < 0) continue;
    const around = text.slice(Math.max(0, at - 160), at + email.length + 80);
    if (SEND_TO.test(around)) return email;
  }
  return "";
}

/** How the posting asks for applications. A user's choice or a source's link wins, then the text; UNKNOWN when neither is clear. */
export function applyHow({ postingText, postingUrl, applyUrl = "", applyWay = null, applyEmail = "" }: ApplyInput): ApplyHow {
  const site = link(applyUrl) || link(postingUrl);
  const typed = applyEmail.trim();
  if (applyWay === "EMAIL") return { way: "EMAIL", email: typed || applicationEmailIn(postingText) || findEmails(postingText)[0] || "", url: site, said: true };
  if (applyWay === "SITE") return { way: "SITE", email: "", url: site, said: true };
  if (typed) return { way: "EMAIL", email: typed, url: site, said: true };

  const email = applicationEmailIn(postingText);
  const online = ONLINE.test(postingText);
  // A source's link and an address in the text both: don't guess between them.
  if (email && !link(applyUrl)) return { way: "EMAIL", email, url: site, said: false };
  if (link(applyUrl) && !email) return { way: "SITE", email: "", url: site, said: true };
  if (!email && online && site) return { way: "SITE", email: "", url: site, said: false };
  return { way: "UNKNOWN", email, url: site, said: false };
}
