# Security

One copy of hunt holds many people's career history, applications and AI keys. This page covers what protects them and what hunt expects of your setup. What is kept and who receives it is in [PRIVACY.md](PRIVACY.md).

## Reporting a vulnerability

Report it privately through GitHub: on the repository's **Security** tab, choose **Report a vulnerability**. Don't open a public issue.

## What hunt does

- **Accounts.** Email and password; passwords are kept as argon2id hashes, at least 8 characters. New accounts need an invite code unless the admin opens sign-up. The first account needs a setup code, written to `setup-code.txt` in the data folder and the server's log; it works once, and five wrong tries replace it.
- **Separation.** Every database query is held to the signed-in account (`src/lib/scope.ts`): reads and changes only find its rows, new rows are its own, and nothing can point at another account's. Background jobs run as the account that started them.
- **Sessions** are encrypted, HttpOnly, SameSite=Lax cookies, Secure over HTTPS, lasting 24 hours, or 30 days with "Keep me signed in". Nothing about them is stored on the server, so a copied cookie works until it expires. Changing the password, turning two-step sign-in on or off, or disabling the account ends its sessions; changing `DOSSIER_SECRET` ends everyone's.
- **Guessing** is rate-limited per internet address and per account. Sign-up and reset requests count too.
- **Password reset** is a link that works once, for an hour. Using it also turns two-step sign-in off.
- **Two-step sign-in** is optional, per account: an authenticator app code or a one-time recovery code.
- **Every request checks the session**, and a test (`src/lib/session-audit.test.ts`) fails when a Server Action or route handler doesn't. Cross-origin requests are refused.
- **Content-Security-Policy** on every page, with a fresh nonce, and the usual security headers.
- **Keys** (AI keys, job source keys, two-step keys) are encrypted with keys derived from `DOSSIER_SECRET`, never sent back to the browser and never logged. An AI key is bound to its account, and a redirect to another host is refused while a key is attached.
- **Server-side requests.** The AI server address a person types, posting links and employer websites are only reached on the public internet, never the server's own network. `HUNT_ALLOW_LOCAL_AI=1` lifts this for AI servers: set it only if you trust every account.
- **Limits.** Each account may start 60 AI jobs and 60 searches an hour. Each job source gets at most 1,000 requests a day from the whole copy, and a daily search at most 10 per account.

## AI and untrusted text

A posting or a pasted reply is someone else's text going into a prompt, and it could try to steer the model. The model has no tools: it only returns text, which is checked against a schema, shown as plain text, and checked for claims your profile doesn't back up. Read every document before you send it.

## Running it safely

- **Use HTTPS** and set `DOSSIER_PUBLIC_URL`. `compose.caddy.yml` does both.
- **Don't expose port 3000 directly.** Behind a proxy without `DOSSIER_PUBLIC_URL`, set `HUNT_TRUST_PROXY=1`, so limits go by the client's real address.
- **Keep `DOSSIER_SECRET`** private and with your backups.
- **Keep the log private.** It can hold the setup code, and reset links on a copy without email.
- **Back up the database** and keep it as private as the server: it holds everyone's data.
- **Turn on two-step sign-in**, at least for the admin.
- **Keep it updated.** The published image (`ghcr.io/saddockaime/hunt`) runs as a normal user, holds no secrets, and is scanned for known vulnerabilities before a version is tagged. See [docs/deploy.md](docs/deploy.md) to check where it was built. Its PDF browser runs without Chromium's sandbox, as usual in containers, and opens only hunt's own pages.

## Dependencies

Advisories that `yarn npm audit --all --recursive` still reported on 28 September 2026:

| Package | Advisory | Why it's accepted |
|---|---|---|
| `deepmerge-ts` 7.1.5, from `@prisma/config` | Stack exhaustion on recursive objects ([GHSA-ggr8-5vv4-36mx](https://github.com/advisories/GHSA-ggr8-5vv4-36mx)) | Only merges Prisma's own config when its CLI starts; no user input reaches it. The fix is in 8.x, which Prisma doesn't support yet. |
| `eslint` 9 | Version no longer supported | Development only. Waits for `eslint-config-next` to support ESLint 10. |

`mysql2`, which Prisma's CLI ships but hunt never loads, is pinned to a patched release in `package.json` `resolutions`. Remove the pin once Prisma updates it.
