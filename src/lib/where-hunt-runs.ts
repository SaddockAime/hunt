// hunt: where this copy of hunt runs, in words the sign-in page and the home
// page can say: "on this computer" when it's opened at the computer itself,
// "on a server" when it's opened at any other address. The address bar is all
// there is to go by, and it's what the person is looking at, so it's right.

export type WhereHuntRuns = "computer" | "server";

const LOCAL = /^(?:localhost|127(?:\.\d{1,3}){3}|\[::1\]|::1)$/i;

/** The host a request was made to, "hunt.example.org:443" or "localhost:3000", as the computer it names. */
export function whereHuntRuns(host: string | null | undefined): WhereHuntRuns {
  const name = (host ?? "").trim().replace(/:\d+$/, "");
  return LOCAL.test(name) ? "computer" : "server";
}

/** The line under the name on the sign-in pages. */
export const WHERE_TAGLINE: Record<WhereHuntRuns, string> = {
  computer: "Your job search, kept on your own computer",
  server: "Your job search, kept on your own server",
};
