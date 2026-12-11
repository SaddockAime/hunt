// hunt: mail from any mailbox, as the inbox check keeps it (keep.ts). Gmail's
// own ids and threads are kept as Gmail gives them; other mailboxes' get a
// prefix, so they never clash with Gmail's or each other's:
//
//   IMAP       id "imap:<Message-ID>"   thread "mail-thread:<first Message-ID of the thread>"
//   Microsoft  id "ms:<Graph id>"       thread the same as IMAP's
//
// Threads follow the Message-IDs: a mail's thread is the first Message-ID in
// its References (or the one it answers, or its own), which is the same for
// every mail of a conversation, and for the application hunt sent first.

export type IncomingMail = {
  /** Unique across mailboxes; kept as EmailMessage.gmailId. */
  id: string;
  threadId: string;
  /** The From header: "Name <address>". */
  from: string;
  to: string;
  subject: string;
  /** The RFC 5322 Message-ID, to answer in the thread. */
  messageId: string;
  text: string;
  date: Date;
  /** Sent from the account itself. */
  outgoing: boolean;
  /** In the inbox, rather than filed elsewhere. */
  inInbox: boolean;
  /** Spam, promotions, drafts and the like: never about an application. */
  noise: boolean;
};

export const IMAP_ID = "imap:";
export const MAIL_THREAD = "mail-thread:";
export const MICROSOFT_ID = "ms:";

/** The <id> parts of a Message-ID, In-Reply-To or References header. */
export function messageIds(header: string | null | undefined): string[] {
  return (header ?? "").match(/<[^<>\s]+>/g) ?? [];
}

/** An IMAP mail's thread: the conversation's first Message-ID. */
export function imapThread({ messageId, inReplyTo, references }: { messageId: string; inReplyTo?: string | null; references?: string | null }): string {
  const root = messageIds(references)[0] ?? messageIds(inReplyTo)[0] ?? messageIds(messageId)[0] ?? messageId.trim();
  return `${MAIL_THREAD}${root}`;
}

/** Whether a thread is Gmail's own, which only the Gmail API can answer in. */
export const isGmailThread = (threadId: string) => !threadId.startsWith(MAIL_THREAD);
