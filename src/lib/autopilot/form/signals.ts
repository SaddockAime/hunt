import { onSite, type Adapter } from "./adapters";
import type { PageSnapshot } from "./snapshot";

/** What the user is told when a form shows a robot check: autopilot fills it in, and never submits it. */
export const ROBOT_CHECK = "The form has an “I'm not a robot” check, which is yours to do. The rest is filled in: open it, check it and press Submit.";

/** What the user is told when the site shows one only after Submit: the form hasn't gone, and waits for them. */
export const ROBOT_CHECK_AFTER = "Autopilot pressed Submit, and the site then asked for an “I'm not a robot” check, which is yours to do. Open the form, do the check and press Submit.";

/**
 * hunt: why autopilot must leave a page to the user without filling it in, or null when it may: the
 * site turned it away, asks for a sign-in, moved off the job site, or has no form hunt can see. A robot
 * check is the caller's to handle: the form is filled in for the user, never submitted.
 */
export function pageProblem(page: PageSnapshot, adapter: Adapter): string | null {
  if ([401, 403, 429].includes(page.status)) return `${adapter.name} turned hunt away (${page.status}). Apply on their site yourself.`;
  if (page.status >= 400) return `The page answered with an error (${page.status}). Check the posting is still open.`;
  let host = "";
  try {
    host = new URL(page.url).hostname.toLowerCase();
  } catch {
    return "The page's address couldn't be read.";
  }
  if (!onSite(adapter, host) && !adapter.ownDomain?.(page)) return `The page moved away from ${adapter.name}, to ${host}. Apply there yourself.`;
  if (page.password) return "The site asks you to sign in or make an account first. That's yours to do.";
  if (page.framedForm) return "The form sits in a frame from another site, which autopilot doesn't fill in.";
  if (page.controls.length === 0 || !page.submit) return "hunt couldn't find the application form on the page.";
  return null;
}

/** Whether the page after Submit is the site's own thank-you page. */
export function submittedPage(page: PageSnapshot, adapter: Adapter): boolean {
  try {
    return adapter.confirmed(new URL(page.url), page.text);
  } catch {
    return false;
  }
}
