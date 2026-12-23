// hunt: the servers of the usual mail providers, to fill in Settings →
// Mailbox. Each wants an app password rather than the account's own: one made
// in the provider's security settings for hunt alone, which can be revoked
// on its own. Outlook.com and Microsoft 365 don't take passwords over IMAP
// any more: they connect with Microsoft instead.

export type MailboxPreset = {
  id: string;
  label: string;
  imap: { host: string; port: number };
  smtp: { host: string; port: number };
  /** Where the provider makes app passwords. */
  appPasswords: string | null;
  note: string;
  /** hunt: how to make the app password, step by step, for someone who has never made one. */
  steps?: readonly string[];
};

export const MAILBOX_PRESETS: readonly MailboxPreset[] = [
  {
    id: "gmail",
    label: "Gmail",
    imap: { host: "imap.gmail.com", port: 993 },
    smtp: { host: "smtp.gmail.com", port: 465 },
    appPasswords: "https://myaccount.google.com/apppasswords",
    note: "Needs 2-Step Verification on your Google account, then an app password. The simplest way to connect Gmail: no Google Cloud project.",
    steps: [
      "Turn on 2-Step Verification in your Google Account's Security page, if it isn't on already. Google asks for it before it makes app passwords.",
      "Open Make an app password (below), type hunt as its name, and press Create.",
      "Google shows a password of 16 letters once. Copy it and paste it below as the App password.",
    ],
  },
  {
    id: "yahoo",
    label: "Yahoo Mail",
    imap: { host: "imap.mail.yahoo.com", port: 993 },
    smtp: { host: "smtp.mail.yahoo.com", port: 465 },
    appPasswords: "https://login.yahoo.com/myaccount/security/",
    note: "Make an app password under Account security.",
    steps: [
      "Open Make an app password (below) and sign in to Yahoo.",
      "Find Generate app password (or App passwords), name it hunt, and press Generate.",
      "Copy the password Yahoo shows and paste it below as the App password.",
    ],
  },
  {
    id: "icloud",
    label: "iCloud Mail",
    imap: { host: "imap.mail.me.com", port: 993 },
    smtp: { host: "smtp.mail.me.com", port: 587 },
    appPasswords: "https://account.apple.com/account/manage",
    note: "Make an app-specific password under Sign-In and Security. The user name is your iCloud address.",
    steps: [
      "Open Make an app password (below) and sign in with your Apple Account.",
      "Under Sign-In and Security, choose App-Specific Passwords, press the +, and name it hunt.",
      "Copy the password Apple shows and paste it below as the App password.",
    ],
  },
  {
    id: "fastmail",
    label: "Fastmail",
    imap: { host: "imap.fastmail.com", port: 993 },
    smtp: { host: "smtp.fastmail.com", port: 465 },
    appPasswords: null,
    note: "Make an app password with access to IMAP and SMTP, under Settings → Privacy & Security → Manage app passwords.",
  },
  {
    id: "zoho",
    label: "Zoho Mail",
    imap: { host: "imap.zoho.com", port: 993 },
    smtp: { host: "smtp.zoho.com", port: 465 },
    appPasswords: null,
    note: "Turn on IMAP access in Zoho Mail's settings, and make an app password under your Zoho account's Security. Accounts in Europe use imap.zoho.eu and smtp.zoho.eu.",
  },
  {
    id: "other",
    label: "Another provider",
    imap: { host: "", port: 993 },
    smtp: { host: "", port: 465 },
    appPasswords: null,
    note: "Your provider's help pages give its IMAP and SMTP servers, often under “mail apps” or “Thunderbird”.",
  },
];

/** Whether a port speaks TLS from the start (993, 465); others upgrade with STARTTLS, which hunt requires. */
export const implicitTls = (port: number) => port === 993 || port === 465;

/**
 * hunt: what's wrong with `uri` as Microsoft's redirect, said before the user
 * finds out on Microsoft's page: a Web redirect must be https, or
 * http://localhost. Null when it's fine.
 */
export function microsoftRedirectProblem(uri: string): string | null {
  let url: URL;
  try {
    url = new URL(uri);
  } catch {
    return "That isn't a web address Microsoft can send you back to. Set DOSSIER_PUBLIC_URL to the address you open hunt at.";
  }
  if (url.protocol === "https:" || url.hostname === "localhost") return null;
  if (url.hostname === "127.0.0.1" || url.hostname === "[::1]") {
    return "Microsoft accepts http:// only for an address that says localhost, and this one doesn't, so its sign-in may refuse it. Connect this mailbox with an app password instead (Any mailbox), or use a hunt that's open at http://localhost or an HTTPS address.";
  }
  return "Microsoft accepts only HTTPS addresses here, or http://localhost. Open hunt at an HTTPS address (docs/remote-access.md shows three ways) and set DOSSIER_PUBLIC_URL to it.";
}
