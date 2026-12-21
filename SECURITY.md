# Security

hunt is a single-user app you run on your own computer or server. It holds your career history, your job applications and, if you use a hosted model, an AI provider's API key. This page covers what protects that data, what it expects from your setup, and how to report a problem. What hunt keeps, for how long and who receives what is in [PRIVACY.md](PRIVACY.md).

## Reporting a vulnerability

Please report it privately through GitHub: on the repository's **Security** tab, choose **Report a vulnerability**. Don't open a public issue for it.

## What hunt does

- **Sign-in.** One password, kept only as an argon2id hash in `DOSSIER_PASSWORD`, so the environment doesn't reveal it; the server won't start with the password itself there. The session is an encrypted, HttpOnly, SameSite=Lax cookie, marked Secure over HTTPS. Failed sign-ins are rate-limited per IP and overall. See [Sign-in](DEVELOPMENT.md#sign-in).
- **Two-step sign-in.** Optional, in Settings → Sign-in: a code from an authenticator app, or a one-time recovery code, on top of the password. Turning it on, turning it off and making new recovery codes each ask for the password again and count as sign-in attempts, with the same limits. Turning it on signs out every other browser. Its settings live in `two-step.json` in the data folder; if that file is damaged, hunt refuses every sign-in rather than fall back to the password alone, until `./hunt.sh reset-password` clears it.
- **Sessions are stateless.** Nothing about a session is stored on the server, so signing out deletes the cookie in that browser and nothing more: a copy of the cookie taken before would keep working until it expires (24 hours, or 30 days with "Keep me signed in"). Changing the password, changing `DOSSIER_SECRET`, or turning two-step sign-in on or off ends every session at once.
- **Every request checks the session.** The proxy only does a quick check before a page renders, so each page, Server Action and route handler checks the session again next to the data. Server Actions go through `action()`, route handlers through `route()`, and a test (`src/lib/session-audit.test.ts`) fails when one doesn't. The only exceptions are signing in and signing out.
- **Cross-site requests.** Next.js refuses Server Actions from another origin, and `route()` does the same for route handlers.
- **Content-Security-Policy.** Every page gets a policy with a fresh nonce: scripts run only when they carry it, nothing loads from other hosts, and no other site may frame hunt. `next.config.ts` adds `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Cross-Origin-Opener-Policy` and `Permissions-Policy` to every response.
- **API keys.** Stored encrypted with a key derived from `DOSSIER_SECRET`, never sent to the browser, never logged. The AI provider's key and the job sources' keys each have their own derived key, and each job source's key only goes to that source. The AI server's address is yours to set, so when a request carries a key, hunt doesn't follow a redirect to another host.
- **Job sources.** Find jobs is off until a source is chosen. Searches go from the server to that source's fixed address only, with a time and size limit; the browser never talks to a job source. A link in a result is kept only when it's `http(s)`, and postings sent back from the browser are checked the same way. Fetching the rest of a posting goes through the same guarded fetcher as Fetch, so it never reaches the server's own network.
- **Google.** Gmail and Calendar are off until you enter your own OAuth client and connect. Signing in is OAuth's authorization code flow with a `state` signed by a key derived from `DOSSIER_SECRET`, valid for 10 minutes, and the callback needs your session too. The refresh token and the client's secret are stored encrypted, each with its own derived key, and never sent to the browser or logged; access tokens stay in the server's memory. hunt asks only for the permissions of the features you choose (sending, reading, free/busy and events), and every send needs your confirmation.
- **Mailbox.** Settings → Mailbox connects only over TLS (from the start on ports 993 and 465, STARTTLS required on any other), and only to mail servers on the internet: an address on hunt's own computer or local network is refused unless whoever runs hunt sets `HUNT_ALLOW_LOCAL_MAIL=1` (the desktop app allows it, for a mail bridge on the same computer). hunt connects to the address it checked, so the name can't be pointed elsewhere in between. The saved password is only ever sent to the servers and user name it was saved for: change any of them and it has to be typed again. The same goes for a notification channel's SMTP password or ntfy token. What a mail server says in an error goes to the server's log, not to the browser.
- **MCP connector.** Off until you turn it on. Any app can register itself, under any name, so the page that asks you to allow one marks it as unverified and shows the address it sends you back to. A sign-in code works once, for five minutes, and only with the PKCE verifier of the app that asked.
- **Errors.** Unexpected errors are logged on the server without the data involved; the browser only gets a generic message.

## AI and untrusted text

A job posting, or a reply from Gmail, is text someone else wrote, and it goes into prompts. It could try to steer the model ("ignore your instructions and…"). What limits the damage:

- The model has no tools: it can't read your other data, browse or change anything. It only returns text.
- What it returns is shown as plain text, never as HTML, and checked against a schema before it's saved.
- The fact guard flags claims in a draft that your profile doesn't back up.
- You read every document before you send it, and a drafted answer to a mail only goes out when you confirm it.
- Reading a mail only suggests a status for its application, which you take up or not.

So the worst a hostile posting or mail can do is get odd wording into its own draft, or suggest the wrong status.

## Running it safely

- **On a server, use HTTPS.** On your own computer, `./hunt.sh` only listens on `localhost`, so this doesn't arise. On a server, put hunt behind a reverse proxy that ends TLS (Caddy, Traefik, nginx). Set `Strict-Transport-Security` there. hunt adds `upgrade-insecure-requests` to its policy when the proxy says the request came over HTTPS (`X-Forwarded-Proto`).
- **Don't expose port 3000 directly.** The sign-in limits go by the last `X-Forwarded-For` entry, which is only the real client behind a proxy. hunt takes it as real when `DOSSIER_PUBLIC_URL` is set or `HUNT_TRUST_PROXY=1` (`compose.caddy.yml` sets both). Otherwise a browser that signed in before is limited by its own id, not by an address anyone could write, so nobody can lock you out by failing sign-ins under your address; new browsers still share a limit.
- **Pick a long `DOSSIER_SECRET`** and keep it with your backups: without it, saved API keys can't be read. Changing it or the password signs out every session.
- **Keep it updated.** Settings → About tells you when a new version is out.
- **The published image** (`ghcr.io/saddockaime/hunt`) runs as a normal user, not root, and holds no secrets or data: it reads them when it starts. Each version is scanned for known vulnerabilities before it's tagged, and published with a software bill of materials and a signed statement of where it was built (`gh attestation verify`, see [docs/deploy.md](docs/deploy.md)). The scan only knows published vulnerabilities, and the PDF browser inside it runs without Chromium's own sandbox, as is usual in containers, but it opens only hunt's own pages. The latest image can be scanned again by hand at any time (Actions → Image scan).

## Dependencies

Advisories that `yarn npm audit --all --recursive` still reports, checked on 28 September 2026:

| Package | Advisory | Why it's accepted |
|---|---|---|
| `deepmerge-ts` 7.1.5, from `@prisma/config` | Stack exhaustion on recursive objects ([GHSA-ggr8-5vv4-36mx](https://github.com/advisories/GHSA-ggr8-5vv4-36mx)) | Only merges Prisma's own config when its CLI starts; no user input reaches it. The fix is in 8.x, which Prisma doesn't support yet. |
| `eslint` 9 | Version no longer supported | Development only. Waits for `eslint-config-next` to support ESLint 10. |

`mysql2`, which Prisma's CLI ships but hunt never loads (it uses PostgreSQL), is pinned to a patched release in `package.json` `resolutions`. Remove the pin once Prisma updates it.
