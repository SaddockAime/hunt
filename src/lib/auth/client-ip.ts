/**
 * The client's IP for rate limiting: the last X-Forwarded-For entry. Behind
 * a reverse proxy that appends the address it sees (like CapRover's nginx),
 * that's the real client; without one, Next.js fills the header in from the
 * socket. A client connecting directly can fake it, which is why failed
 * sign-ins are also limited per account (login-throttle.ts).
 */
export function clientIp(headers: Headers): string {
  const forwarded = headers.get("x-forwarded-for");
  const last = forwarded?.split(",").at(-1)?.trim();
  return last || "unknown";
}

/**
 * hunt: whether that header comes from a reverse proxy, so the address in it
 * is the client's own: DOSSIER_PUBLIC_URL is set (hunt is served at an
 * address of its own, so through a proxy), or HUNT_TRUST_PROXY=1 says so.
 * Otherwise anyone connecting can write the header, so a browser that
 * signed in here before isn't held to it (login-throttle.ts).
 */
export function trustsProxy(): boolean {
  return Boolean(process.env.DOSSIER_PUBLIC_URL?.trim()) || process.env.HUNT_TRUST_PROXY === "1";
}
