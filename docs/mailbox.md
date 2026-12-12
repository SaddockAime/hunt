# Connect your mailbox

hunt can send your applications from your own address and find employers' replies, so each reply shows next to its application. There are three ways to connect mail:

| Your mail | Way | Set up in |
|---|---|---|
| Gmail, Yahoo, iCloud, Fastmail, Zoho, or your provider's mail | An app password over IMAP and SMTP | Settings → Mailbox → **Any mailbox (IMAP)** |
| Outlook.com, Hotmail, Microsoft 365 | Microsoft's sign-in, with an app registration of your own | Settings → Mailbox → **Outlook or Microsoft 365** |
| Gmail with Google Calendar too | Your own Google client | Settings → Google ([guide](google.md)) |

Whichever you choose, hunt sends only when you press **Send**, and never changes, moves, deletes or marks your mail. It reads only your inbox, and only keeps mail about your applications (or, with **Every new email** in Settings → Google, every new mail, which waits under **Needs a look**).

When Gmail is connected in Settings → Google and allowed to send, hunt sends from Gmail; a mailbox is then only read for replies.

## Any mailbox, with an app password

1. Open **Settings → Mailbox** and choose your provider. hunt fills in its servers.
2. Make an **app password** in your provider's security settings. It's a password for hunt alone, which you can take back on its own without changing your real one. Most providers need two-step verification turned on first.
   - **Gmail:** Google Account → Security → 2-Step Verification, then [App passwords](https://myaccount.google.com/apppasswords). This is the simplest way to connect Gmail: no Google Cloud project.
   - **Yahoo:** Account security → Generate app password.
   - **iCloud:** [account.apple.com](https://account.apple.com/account/manage) → Sign-In and Security → App-Specific Passwords.
   - **Fastmail:** Settings → Privacy & Security → Manage app passwords, with access to IMAP and SMTP.
   - **Zoho:** turn on IMAP access in Zoho Mail's settings, then make an app password in your Zoho account's Security. Accounts in Europe use `imap.zoho.eu` and `smtp.zoho.eu`.
   - **Another provider:** its help pages give the IMAP and SMTP servers, often under "mail apps" or "Thunderbird".
3. Enter your address and the app password, and press **Connect**. hunt signs in to both servers first and saves nothing unless both work.

hunt only talks to mail servers over encrypted connections: ports 993 (IMAP) and 465 (SMTP) are encrypted from the start, and on any other port the server must offer STARTTLS, or hunt won't send the password.

Mail sent by SMTP doesn't show in your mail app's **Sent** folder; it's in hunt, on its application. Replies to it arrive in your inbox as usual, and hunt finds them.

## Outlook.com and Microsoft 365

Microsoft no longer accepts passwords over IMAP for Outlook.com, so hunt connects through Microsoft's own sign-in. As with Google, you make the app registration yourself, so Microsoft only ever deals with you. It takes about five minutes and is free.

1. Sign in to the [Microsoft Entra admin center](https://entra.microsoft.com/#view/Microsoft_AAD_RegisteredApps/ApplicationsListBlade) with your Microsoft account and open **App registrations** → **New registration**.
2. Name it hunt. Under **Supported account types**, choose the one for **any organizational directory and personal Microsoft accounts**.
3. Under **Redirect URI**, choose **Web** and paste the address Settings → Mailbox shows (it ends in `/api/microsoft/callback`). Press **Register**.
4. Copy the **Application (client) ID** into Settings → Mailbox.
5. Under **Certificates & secrets**, make a **New client secret** and paste its **Value** (not its ID) into Settings → Mailbox. Microsoft shows it only once. When it expires, make a new one and paste it the same way.
6. Press **Connect with Microsoft** and allow reading and sending mail.

hunt asks Microsoft for: your address (`User.Read`), reading mail (`Mail.Read`), sending mail (`Mail.Send`), and staying signed in (`offline_access`). Mail hunt sends through Microsoft is kept in your **Sent Items**.

Work and school accounts: your organisation may need an administrator to allow the app first. Microsoft says so on its sign-in page.

## If something goes wrong

- **"hunt doesn't connect to mail servers on its own computer or local network."** hunt only connects to mail servers on the internet, so nobody who gets at your hunt can use this form to look around your network. If your mail server really is at home, or you use a mail bridge on the same computer (Proton Mail Bridge, for example), whoever runs hunt sets `HUNT_ALLOW_LOCAL_MAIL=1` in `.env` and restarts it. The desktop app allows it already.
- **"Enter the app password again: the server or user name changed."** hunt sends the saved password only to the servers and user name it was saved for. Type it again when you change one of them.
- **"refused the user name or password"**: use an app password, not your account's own, and check that IMAP is turned on in your provider's settings.
- **"didn't answer on that port"**: check the server name and port; some networks block outgoing mail ports.
- **"Microsoft no longer accepts hunt's access"**: the secret expired or access was taken back. Make a new client secret if needed, then **Connect again**.

Settings → Mailbox shows when the mailbox was last checked, or what went wrong. **Test connection** signs in again without reading or sending anything. **Disconnect** forgets the password or Microsoft's access; mail already in hunt stays.
