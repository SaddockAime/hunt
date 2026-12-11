// hunt: whether Google will take a redirect URI, said before the user finds
// out in Google Cloud Console. Google's rules for a Web application client:
// HTTPS, except for localhost; no raw IP address as the host, except
// localhost's; and a domain that ends in a public top-level domain.

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);
/** Top-level names that only work inside a home or office network. */
const PRIVATE_TLDS = /\.(?:local|lan|home|internal|intranet|corp|test|example|invalid|localhost|home\.arpa)$/i;
const IPV4 = /^\d{1,3}(?:\.\d{1,3}){3}$/;

/** What's wrong with `uri` for Google, in a sentence with what to do; null when it's fine. */
export function redirectProblem(uri: string): string | null {
  let url: URL;
  try {
    url = new URL(uri);
  } catch {
    return "That isn't a web address hunt can use. Set DOSSIER_PUBLIC_URL to the address you open hunt at.";
  }
  const host = url.hostname.toLowerCase();
  if (LOCAL_HOSTS.has(host)) return null;
  const fix = "Open hunt at an HTTPS address with a domain name (docs/remote-access.md shows three ways), and set DOSSIER_PUBLIC_URL to it.";
  if (IPV4.test(host) || host.startsWith("[")) return `Google doesn't accept an IP address here, only localhost or a domain name. ${fix}`;
  if (url.protocol !== "https:") return `Google accepts http:// only for localhost. ${fix}`;
  if (!host.includes(".") || PRIVATE_TLDS.test(host)) return `Google accepts only domains that end in a public name, such as .com, .org or .net. ${fix}`;
  return null;
}
