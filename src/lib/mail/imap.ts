import "server-only";

import { ImapFlow, type FetchMessageObject, type MessageStructureObject } from "imapflow";

import { htmlToText } from "@/lib/google/mime";
import { logServerWarning } from "@/lib/log";

import type { ImapSettings } from "./account";
import { MailError } from "./errors";
import { mailServer } from "./host-guard";
import { IMAP_ID, imapThread, type IncomingMail } from "./incoming";
import { implicitTls } from "./presets";

// hunt: reading a mailbox over IMAP (imapflow). Only the inbox, only what's
// new since the last check (by UID), and only each mail's text: never
// attachments. Nothing is changed in the mailbox: mail stays unread.

/** The first check looks this far back, as Gmail's does. */
const FIRST_LOOK_DAYS = 21;
/** At most this many mails a check; the rest come next time. */
const MAX_MAILS = 200;
/** A mail's text is read up to this size. */
const MAX_TEXT_BYTES = 200_000;
const TIMEOUT_MS = 30_000;

type Connection = Pick<ImapSettings, "imapHost" | "imapPort" | "username" | "password">;

function client(settings: Connection, server: { host: string; servername?: string }): ImapFlow {
  return new ImapFlow({
    host: server.host,
    servername: server.servername,
    port: settings.imapPort,
    secure: implicitTls(settings.imapPort),
    // Never a password in the clear: STARTTLS or nothing.
    doSTARTTLS: implicitTls(settings.imapPort) ? undefined : true,
    auth: { user: settings.username, pass: settings.password },
    logger: false,
    connectionTimeout: TIMEOUT_MS,
    greetingTimeout: TIMEOUT_MS,
    socketTimeout: TIMEOUT_MS * 2,
    clientInfo: { name: "hunt" },
  });
}

/** A certificate or protocol failure on the secure connection (Node's and OpenSSL's words for it). */
const TLS_FAILURE = /certificate|self[- ]signed|ssl|tls|wrong version number|ERR_SSL|CERT_|DEPTH_ZERO/i;

/** What went wrong, for the user. The server's own words go to the server's log only: they're whatever the other end chose to say. */
function problem(error: unknown): MailError {
  const value = error as { authenticationFailed?: boolean; code?: string; responseText?: string; message?: string };
  // "revoked": the sign-in is refused, so the scheduled checks stop until the password changes (mail/sync.ts).
  if (value.authenticationFailed) return new MailError("The mail server refused the user name or password. Check them, and use an app password if your provider has them.", undefined, { problem: "revoked" });
  if (value.code === "ENOTFOUND" || value.code === "EAI_AGAIN") return new MailError("That IMAP server wasn't found. Check its name.");
  if (TLS_FAILURE.test(`${value.code ?? ""} ${value.message ?? ""}`)) {
    return new MailError("The secure connection to the IMAP server failed on its certificate or settings. Check the port: 993 is secure from the start, 143 upgrades with STARTTLS.", value.code || value.message);
  }
  if (value.code === "ECONNREFUSED" || value.code === "ETIMEDOUT" || value.code === "ECONNRESET") return new MailError("The IMAP server didn't answer on that port. Check the server and port.", value.code, { transient: true });
  return new MailError("Reading mail didn't work. Check the IMAP server and port, then try again.", value.responseText || value.message);
}

async function connected<T>(settings: Connection, work: (imap: ImapFlow) => Promise<T>): Promise<T> {
  const imap = client(settings, await mailServer(settings.imapHost));
  // A failing socket emits "error" too; without a listener it would end the process.
  imap.on("error", () => {});
  try {
    await imap.connect();
  } catch (error) {
    throw problem(error);
  }
  try {
    return await work(imap);
  } catch (error) {
    throw error instanceof MailError ? error : problem(error);
  } finally {
    await imap.logout().catch(() => imap.close());
  }
}

/** Signs in and opens the inbox, to test the settings. */
export async function testImap(settings: Connection): Promise<void> {
  await connected(settings, async (imap) => {
    const lock = await imap.getMailboxLock("INBOX", { readOnly: true });
    lock.release();
  });
}

/** The part to read a mail's text from: its plain text, else its HTML; never an attachment. */
export function textPart(node: MessageStructureObject | undefined): { part: string; html: boolean } | null {
  if (!node) return null;
  const leaves: MessageStructureObject[] = [];
  const walk = (current: MessageStructureObject) => {
    if (current.childNodes?.length) current.childNodes.forEach(walk);
    else leaves.push(current);
  };
  walk(node);
  const inline = leaves.filter((leaf) => leaf.disposition !== "attachment");
  const plain = inline.find((leaf) => leaf.type === "text/plain");
  const html = inline.find((leaf) => leaf.type === "text/html");
  const chosen = plain ?? html;
  return chosen ? { part: chosen.part ?? "1", html: chosen === html } : null;
}

/** One header's value from fetched header lines, unfolded. */
export function headerValue(headers: Buffer | undefined, name: string): string {
  const text = headers?.toString("utf8").replace(/\r?\n[ \t]+/g, " ") ?? "";
  const line = text.split(/\r?\n/).find((entry) => entry.toLowerCase().startsWith(`${name.toLowerCase()}:`));
  return line ? line.slice(name.length + 1).trim() : "";
}

const address = (list: { name?: string; address?: string }[] | undefined) =>
  (list ?? []).map((entry) => (entry.name ? `${entry.name.replace(/[<>"]/g, "")} <${entry.address ?? ""}>` : (entry.address ?? ""))).join(", ");

/** A fetched message as the inbox check keeps it. */
export function toIncoming(message: FetchMessageObject, text: string, ownAddress: string): IncomingMail | null {
  const envelope = message.envelope;
  if (!envelope?.messageId) return null;
  const from = envelope.from?.[0];
  return {
    id: `${IMAP_ID}${envelope.messageId}`,
    threadId: imapThread({ messageId: envelope.messageId, inReplyTo: envelope.inReplyTo, references: headerValue(message.headers, "references") }),
    from: address(envelope.from),
    to: address(envelope.to),
    subject: envelope.subject ?? "",
    messageId: envelope.messageId,
    text,
    date: new Date(envelope.date ?? message.internalDate ?? Date.now()),
    outgoing: (from?.address ?? "").toLowerCase() === ownAddress.toLowerCase(),
    inInbox: true,
    noise: message.flags?.has("\\Draft") ?? false,
  };
}

/** "<uidvalidity>:<last uid>", where the last check stopped. */
const parseCursor = (cursor: string | null) => {
  const match = /^(\d+):(\d+)$/.exec(cursor ?? "");
  return match ? { validity: match[1], last: Number(match[2]) } : null;
};

/** New mail in the inbox since `cursor`, and where to carry on from. */
export async function fetchNewMail(settings: Connection & { email: string }, cursor: string | null): Promise<{ mails: IncomingMail[]; cursor: string }> {
  return connected(settings, async (imap) => {
    const lock = await imap.getMailboxLock("INBOX", { readOnly: true });
    try {
      const mailbox = imap.mailbox;
      if (!mailbox) throw new MailError("The inbox couldn't be opened.");
      const validity = String(mailbox.uidValidity);
      const since = parseCursor(cursor);
      // The same inbox as last time: what came after; otherwise, the last few weeks.
      let uids: number[];
      if (since && since.validity === validity) {
        uids = since.last + 1 < mailbox.uidNext ? ((await imap.search({ uid: `${since.last + 1}:*` }, { uid: true })) || []).filter((uid) => uid > since.last) : [];
      } else {
        uids = (await imap.search({ since: new Date(Date.now() - FIRST_LOOK_DAYS * 86_400_000) }, { uid: true })) || [];
      }
      // The oldest first, so a busy inbox is read in order: what's over the
      // limit waits for the next check instead of being passed over for good.
      uids.sort((a, b) => a - b);
      const more = uids.length > MAX_MAILS;
      uids = uids.slice(0, MAX_MAILS);
      const last = more ? uids[uids.length - 1] : Math.max(since && since.validity === validity ? since.last : 0, mailbox.uidNext - 1, ...uids);
      if (uids.length === 0) return { mails: [], cursor: `${validity}:${last}` };

      // Everything about the messages first: no other command may run while a fetch is read.
      const messages = await imap.fetchAll(uids.join(","), { uid: true, envelope: true, bodyStructure: true, flags: true, internalDate: true, headers: ["references"] }, { uid: true });
      const mails: IncomingMail[] = [];
      let unreadable = 0;
      for (const message of messages) {
        const part = textPart(message.bodyStructure);
        let text = "";
        if (part) {
          try {
            const download = await imap.download(String(message.uid), part.part, { uid: true, maxBytes: MAX_TEXT_BYTES });
            if (download.content) {
              const chunks: Buffer[] = [];
              for await (const chunk of download.content) chunks.push(Buffer.from(chunk as Uint8Array));
              text = Buffer.concat(chunks).toString("utf8");
              if (part.html) text = htmlToText(text);
            }
          } catch (error) {
            // A connection that's gone fails the whole check, to be asked again from the same place. A single mail the
            // server can't give (a broken part) is kept without its text, so it doesn't stall every check after it.
            if (!imap.usable) throw error;
            unreadable++;
            text = "";
          }
        }
        const mail = toIncoming(message, text, settings.email);
        if (mail) mails.push(mail);
      }
      if (unreadable > 0) logServerWarning("mailbox check", `${unreadable} ${unreadable === 1 ? "mail's text" : "mails' texts"} couldn't be read from the server and ${unreadable === 1 ? "was" : "were"} kept without it`);
      return { mails, cursor: `${validity}:${last}` };
    } finally {
      lock.release();
    }
  });
}
