# Install hunt

hunt is one program that keeps running: it checks for jobs every morning, backs up every night and prints your PDFs. Each person runs their own copy, on their own computer or a server, and nobody else can see it.

Pick the way that suits you:

| Where | How | You need |
|---|---|---|
| Your own computer | `./hunt.sh` (see [README](../README.md#run-it-with-one-command)) or the [desktop app](../README.md#desktop-app-linux-and-windows) | Docker, or nothing for the desktop app |
| Any computer or server with Docker | [One container](#one-container-any-docker-host) | Docker, 1 GB of memory |
| A server with a domain name | [One container with HTTPS](#a-server-with-a-domain-https-with-caddy) | Docker, a domain, ports 80 and 443 |

## What hunt needs to run

- **Memory:** about 1 GB. hunt starts Chromium only to print a PDF, and closes it again after a few idle minutes.
- **Disk:** a few hundred MB for the image, and room for your data and its nightly backups.
- **Processor:** any 64-bit Intel/AMD (amd64) or ARM (arm64) one, including a Raspberry Pi 4 or 5 with a 64-bit system.
- **A process that keeps running.** The job agent, the inbox check and the backups run inside hunt on a timer. Platforms that start a program only when a request comes in and stop it afterwards ("serverless", such as Vercel, Netlify or AWS Lambda) can't run hunt. Anything that runs a Docker container and keeps it running can: a VPS, a home server, a NAS, or a container platform with a persistent volume.
- **One volume** for `/data`: the database, the password, the key that encrypts your saved keys (`/data/secret`), and the backups. Back it up: it's all your data.

## One container (any Docker host)

The published image, `ghcr.io/saddockaime/hunt`, has everything: hunt, its database (SQLite) and Chromium. Nothing to build, and nothing to set.

1. Download [compose.lite.yml](../compose.lite.yml) to a folder of its own, or clone this repository.
2. Start it:

   ```sh
   docker compose -f compose.lite.yml up -d
   ```

3. The first time, hunt prints a one-time link to choose your password:

   ```sh
   docker compose -f compose.lite.yml logs app
   ```

   Look for `First run: choose your password at http://localhost:3000/first-run?token=…`, and open it.

It listens on the computer itself only (`localhost:3000`). To open it from your phone or elsewhere, see [remote-access.md](remote-access.md).

Without Compose, the same in one command:

```sh
docker run -d --name hunt --restart unless-stopped \
  -p 127.0.0.1:3000:3000 -v hunt-data:/data \
  -e DATABASE_URL=file:/data/hunt.db \
  ghcr.io/saddockaime/hunt:latest
```

**Settings** go in a `.env` file next to `compose.lite.yml`, all optional: `HUNT_PORT` (another port), `TZ` (your time zone, such as `Africa/Kigali`, for the nightly backup and the job agent's hour), `DOSSIER_PUBLIC_URL` (the address you open hunt at, once it's reachable from elsewhere), and the `DOSSIER_AI_*` variables in [compose.production.yml](../compose.production.yml). Most settings are made in the app instead.

**Updating:** `docker compose -f compose.lite.yml pull && docker compose -f compose.lite.yml up -d`. Your data stays in the volume.

**A folder instead of a volume:** hunt runs as the image's `node` user (uid 1000), not as root. If you mount a folder of your own on `/data` (`-v /srv/hunt:/data`), that user must be able to write to it: `sudo chown -R 1000:1000 /srv/hunt`. Otherwise hunt stops at the first start, saying it can't write its data. A named volume, as above, needs nothing.

**A mail server at home, or a proxy in front:** `HUNT_ALLOW_LOCAL_MAIL=1` lets Settings → Mailbox connect to a mail server on your own network, and `HUNT_TRUST_PROXY=1` tells hunt a reverse proxy is in front when `DOSSIER_PUBLIC_URL` isn't set. Both are explained in [SECURITY.md](../SECURITY.md).

**Postgres instead of SQLite:** `./hunt.sh` and [compose.production.yml](../compose.production.yml) run hunt with PostgreSQL. SQLite is enough for one person; choose Postgres if you already run one and back it up.

## A server with a domain (HTTPS with Caddy)

[Caddy](https://caddyserver.com) gets and renews a free HTTPS certificate from Let's Encrypt for your domain.

1. Point your domain, such as `hunt.example.org`, at the server: an `A` record with its IPv4 address (and `AAAA` for IPv6).
2. Open ports 80 and 443 in the server's firewall.
3. Next to the two compose files, make a `.env` with your domain and time zone:

   ```sh
   HUNT_DOMAIN=hunt.example.org
   TZ=Africa/Kigali
   ```

4. Start both:

   ```sh
   docker compose -f compose.lite.yml -f compose.caddy.yml up -d
   docker compose -f compose.lite.yml -f compose.caddy.yml logs app
   ```

5. Open the first-run link from the log, with your domain in place of `http://localhost:3000`.
6. In Settings → Sign-in, turn on **two-step sign-in**: hunt is on the internet now.

## Keeping it safe

- **Back up the `/data` volume**, or download an export from Settings → Data and backups now and then. hunt's nightly backups are in `/data/backups`, so they're lost with the volume.
- **`/data/secret`** unlocks the keys you saved in Settings. If you set `DOSSIER_SECRET` yourself, keep it with your backups instead.
- **Forgot your password?** Delete the password file, then restart: `docker compose -f compose.lite.yml exec app rm -f /data/password-hash /data/two-step.json` and `docker compose -f compose.lite.yml restart app`. The log prints a new first-run link.
- [SECURITY.md](../SECURITY.md) has more on running hunt on the internet.
