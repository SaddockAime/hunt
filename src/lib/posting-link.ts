import { ActionError } from "@/lib/action";

/** A posting's link as typed, with https:// added when it has no scheme; empty stays empty. Anything but a web address fails. */
export function postingLink(value: string): string {
  const link = value.trim();
  if (!link) return "";
  const withScheme = /^[a-z][a-z\d+.-]*:\/\//i.test(link) ? link : `https://${link}`;
  try {
    const url = new URL(withScheme);
    if (url.protocol === "http:" || url.protocol === "https:") return url.toString();
  } catch {
    // Not a link.
  }
  throw new ActionError("The link to the posting doesn't look like a web address. Fix it or leave it empty.");
}
