# Install hunt

hunt is one program that keeps running: it checks for jobs every morning, backs up every night and prints your PDFs. Each person runs their own copy, on their own computer or a server, and nobody else can see it.

Pick the way that suits you:

| Where | How | You need |
|---|---|---|
| Your own computer | `./hunt.sh` (see [README](../README.md#run-it-with-one-command)) or the [desktop app](../README.md#desktop-app-linux-and-windows) | Docker, or nothing for the desktop app |
| Any computer or server with Docker | [One container](#one-container-any-docker-host) | Docker, 1 GB of memory |
| A server with a domain name | [One container with HTTPS](#a-server-with-a-domain-https-with-caddy) | Docker, a domain, ports 80 and 443 |
| Any host that runs a container | [deploy.md](deploy.md) | A container kept running, one volume at `/data`, HTTPS in front |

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

3. Open `http://localhost:3000` and choose your password. It asks for a setup code, which this shows:

   ```sh
   docker compose -f compose.lite.yml exec app cat /data/setup-code.txt
   ```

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
   docker compose -f compose.lite.yml -f compose.caddy.yml exec app cat /data/setup-code.txt
   ```

5. Open your domain and choose your password with that setup code.
6. In Settings → Sign-in, turn on **two-step sign-in**: hunt is on the internet now.

## Running it day to day

The commands below use the one-container install (`compose.lite.yml`). With `./hunt.sh`, use the same commands with `--env-file .env.hunt -f compose.production.yml`, and the volumes are `hunt_data` and `hunt_pgdata`.

**Is it running, and is it healthy?**

```sh
docker compose -f compose.lite.yml ps          # "healthy" next to app once it has started
docker compose -f compose.lite.yml logs -f app # follow its log; Ctrl+C leaves it running
curl http://localhost:3000/api/health          # 200 when it's up (use your HUNT_PORT)
```

It's healthy when `ps` says `healthy`: Docker asks `/api/health` every 30 seconds. A first start takes up to a minute while it makes its database. It restarts by itself after a crash or a reboot (`restart: unless-stopped`), unless you stopped it yourself.

**Stop, start, restart.** Your data stays in the volume in every case:

```sh
docker compose -f compose.lite.yml stop        # stop it
docker compose -f compose.lite.yml start       # start it again
docker compose -f compose.lite.yml restart app
```

**Which version is running, and going back to an older one.** Every release is published as `ghcr.io/saddockaime/hunt:1.16.0` (an exact version), `:1.16` (the newest patch of that version) and `:latest`. To stay on one version, or to go back after an update that didn't suit you, name it in `.env` next to `compose.lite.yml` and start again:

```sh
HUNT_IMAGE=ghcr.io/saddockaime/hunt:1.16.0
```

```sh
docker compose -f compose.lite.yml up -d
```

Take an export from Settings → Data and backups first: a newer version may change the database in a way an older one can't read. Settings → About shows the version that's running.

**Restoring from a backup.**
- *From an export file* (Settings → Data and backups → Export, or a nightly backup): on the new hunt, choose Settings → Data and backups → Import and pick the file. It shows what the file holds first, and importing replaces what hunt holds now. Keys saved in Settings may need to be entered again.
- *From a copy of the whole volume:* stop hunt, put the volume's files back, start it. A volume copied from one installation to another also needs the same `/data/secret` (it's in the volume), or the saved keys can't be read.
- Nightly backups are the files `dossier-backup-*.json` in `/data/backups`. To take one out of the container: `docker compose -f compose.lite.yml cp app:/data/backups ./hunt-backups`.

**Copying the volume as a backup:**

```sh
docker run --rm -v hunt-lite_data:/data -v "$PWD":/backup alpine tar czf /backup/hunt-data.tgz -C /data .
```

(The volume is named after the compose project: `hunt-lite_data` for `compose.lite.yml`, `hunt_data` for `./hunt.sh`; `docker volume ls` lists them.)

**Removing hunt.**
- Keep your data, remove the container: `docker compose -f compose.lite.yml down`. Starting it again brings everything back.
- Remove it and **all its data, for good**: `docker compose -f compose.lite.yml down -v`. Take an export first.
- Then, to also free the disk the image used: `docker image rm ghcr.io/saddockaime/hunt:latest`.

**Freeing disk.** Each update leaves the old image behind. `docker image prune` removes images no container uses (and asks first); `docker builder prune` clears the build cache, which is only there if you build hunt yourself. Neither touches your volumes, so your data is safe, but `docker system prune --volumes` does delete volumes no container is using: don't run that one on a computer where hunt is stopped.

**Several copies on one computer.** Each way of running hunt is a separate Docker project with its own containers, database and volumes, so they don't share data or ports. If you ran more than one, `docker ps` shows them all:

| Name starts with | What it is | Its data |
|---|---|---|
| `hunt-lite-` | `compose.lite.yml`, the published image | volume `hunt-lite_data` |
| `hunt-app-1`, `hunt-db-1` | `./hunt.sh` or `compose.production.yml` | `hunt_data`, `hunt_pgdata` |
| `hunt-dev-` | the development stack, for working on hunt (see [DEVELOPMENT.md](../DEVELOPMENT.md)) | `hunt-dev_pgdata` and test databases |

Use one of them for your real job search, and stop the others (`docker compose -f <file> stop`) so they don't take memory or a port.

## Keeping it safe

- **Back up the `/data` volume**, or download an export from Settings → Data and backups now and then. hunt's nightly backups are in `/data/backups`, so they're lost with the volume.
- **`/data/secret`** unlocks the keys you saved in Settings. If you set `DOSSIER_SECRET` yourself, keep it with your backups instead.
- **Forgot your password?** Choose **Forgot your password?** on the sign-in page, then **Make a reset code**; `docker compose -f compose.lite.yml exec app cat /data/reset-code.txt` shows it.
- [SECURITY.md](../SECURITY.md) has more on running hunt on the internet.
