/** User-facing messages shared by Server Actions, route handlers and the pages calling them. */
export const messages = {
  signedOut: "You've been signed out. Sign in again to continue.",
  invalidInput: "Some details aren't valid. Check the highlighted fields.",
  unexpected: "Something went wrong on the server. Please try again.",
  crossOrigin: "This request didn't come from hunt's own pages, so it was blocked.",
  offline: "Couldn't reach hunt. Check your connection and try again.",
  updated: "hunt was updated while this page was open. Reload the page, then try again.",
} as const;
