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
};

export const MAILBOX_PRESETS: readonly MailboxPreset[] = [
  {
    id: "gmail",
    label: "Gmail",
    imap: { host: "imap.gmail.com", port: 993 },
    smtp: { host: "smtp.gmail.com", port: 465 },
    appPasswords: "https://myaccount.google.com/apppasswords",
    note: "Needs 2-Step Verification on your Google account, then an app password. The simplest way to connect Gmail: no Google Cloud project.",
  },
  {
    id: "yahoo",
    label: "Yahoo Mail",
    imap: { host: "imap.mail.yahoo.com", port: 993 },
    smtp: { host: "smtp.mail.yahoo.com", port: 465 },
    appPasswords: "https://login.yahoo.com/myaccount/security/",
    note: "Make an app password under Account security.",
  },
  {
    id: "icloud",
    label: "iCloud Mail",
    imap: { host: "imap.mail.me.com", port: 993 },
    smtp: { host: "smtp.mail.me.com", port: 587 },
    appPasswords: "https://account.apple.com/account/manage",
    note: "Make an app-specific password under Sign-In and Security. The user name is your iCloud address.",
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
