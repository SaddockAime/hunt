import "server-only";

import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

import { isDesktopApp } from "@/lib/desktop";
import { isPublicAddress } from "@/lib/posting-fetch";

import { MailError } from "./errors";

// hunt: which mail servers hunt connects to. A mail server is on the
// internet, so an address on this computer or its network is refused: a
// signed-in browser (or someone who stole its session) can't use the mailbox
// form to look around the server's own network. Whoever runs the server can
// allow it with HUNT_ALLOW_LOCAL_MAIL=1, for a mail server at home; the
// desktop app allows it, where a mail bridge runs on the same computer.

const REFUSED =
  "hunt doesn't connect to mail servers on its own computer or local network. Whoever runs hunt can allow it by setting HUNT_ALLOW_LOCAL_MAIL=1.";

/** Whether local mail servers are allowed here. */
const localMailAllowed = () => process.env.HUNT_ALLOW_LOCAL_MAIL === "1" || isDesktopApp();

/**
 * Where to connect for `host`: the address it has now, checked, with the name
 * kept for the certificate, so the name can't point somewhere else between
 * the check and the connection. A name that isn't found is left to the
 * connection, which says so.
 */
export async function mailServer(host: string): Promise<{ host: string; servername?: string }> {
  if (localMailAllowed()) return { host };
  if (isIP(host)) {
    if (!isPublicAddress(host)) throw new MailError(REFUSED);
    return { host };
  }
  if (/(^|\.)localhost\.?$/i.test(host)) throw new MailError(REFUSED);
  const addresses = await lookup(host, { all: true }).catch(() => []);
  if (addresses.length === 0) return { host };
  if (addresses.some(({ address }) => !isPublicAddress(address))) throw new MailError(REFUSED);
  return { host: addresses[0].address, servername: host };
}
