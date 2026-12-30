# Install hunt

hunt is one Docker image and a PostgreSQL database. It keeps running, so it can search every day and send its emails.

| Where | How | You need |
|---|---|---|
| Your own computer | `./hunt.sh` (see [README](../README.md#run-it-with-one-command)) | Docker |
| A server with a domain | [With HTTPS](#a-server-with-a-domain) | Docker, a domain, ports 80 and 443 |
| Any host that runs a container | [deploy.md](deploy.md) | A container kept running, PostgreSQL, HTTPS in front |

**Needs:** a 64-bit Intel/AMD or ARM machine, about 1 GB of memory for hunt plus the database's, and a process that stays up. Serverless platforms can't run it.

## Settings

`./hunt.sh` makes `.env.hunt` with `POSTGRES_PASSWORD`, `DOSSIER_SECRET`, `HUNT_PORT` and `TZ`. Add what you need, then run `./hunt.sh` again:

| Setting | What it does |
|---|---|
| `HUNT_SMTP_URL` | The mail account hunt sends from, e.g. `smtps://user:password@smtp.example.com:465`: password links, new jobs, follow-up reminders |
| `HUNT_MAIL_FROM` | The sender's address |
| `DOSSIER_PUBLIC_URL` | The address people open, e.g. `https://jobs.example.com`. Needed with `HUNT_SMTP_URL` |
| `HUNT_TRUST_PROXY` | `1` behind a reverse proxy when `DOSSIER_PUBLIC_URL` isn't set |
| `HUNT_ALLOW_LOCAL_AI` | `1` to allow an AI server on your own network. Only if you trust every account |
| `HUNT_IMAGE` | A published image to use instead of building, e.g. `ghcr.io/saddockaime/hunt:2.1.0` |

Without email, reset links are written to the log, and the admin can make them in **Settings → People**.

## A server with a domain

[Caddy](https://caddyserver.com) gets and renews the HTTPS certificate.

1. Point your domain at the server (an `A` record, and `AAAA` for IPv6) and open ports 80 and 443.
2. In the `hunt` folder, make the settings and add your domain:

   ```sh
   cat > .env.hunt <<EOF
   POSTGRES_PASSWORD=$(openssl rand -hex 24)
   DOSSIER_SECRET=$(openssl rand -hex 32)
   HUNT_DOMAIN=hunt.example.org
   TZ=Africa/Kigali
   EOF
   chmod 600 .env.hunt
   ```

3. Start it, and read the setup code:

   ```sh
   docker compose --env-file .env.hunt -f compose.production.yml -f compose.caddy.yml up -d --build
   docker compose --env-file .env.hunt -f compose.production.yml exec app cat /data/setup-code.txt
   ```

4. Open your domain, make the first account with the code, and turn on two-step sign-in in **Settings → Sign-in**.

On such a server use these two files every time, not `./hunt.sh`, which leaves Caddy out. To update: `git pull`, then the `up -d --build` command again.

## Accounts

The first account is the admin. In **Settings → People** the admin makes invite links, opens sign-up to everyone, turns accounts off or deletes them, and makes password links. In **Settings → Job sources** the admin switches sources on for everyone and enters their keys. Each person brings their own AI key.

## Day to day

The commands are for `./hunt.sh`'s setup. With Caddy, add `-f compose.caddy.yml`.

```sh
docker compose --env-file .env.hunt -f compose.production.yml ps          # "healthy" once started
docker compose --env-file .env.hunt -f compose.production.yml logs -f app
docker compose --env-file .env.hunt -f compose.production.yml stop        # your data stays
docker compose --env-file .env.hunt -f compose.production.yml start
```

## Backups

hunt doesn't back up by itself. Dump the database on a schedule and keep the file somewhere else, with your `.env.hunt`:

```sh
docker compose --env-file .env.hunt -f compose.production.yml exec -T db pg_dump -U dossier dossier > hunt.sql
```

To restore it:

```sh
docker compose --env-file .env.hunt -f compose.production.yml stop app
docker compose --env-file .env.hunt -f compose.production.yml exec db dropdb -U dossier dossier
docker compose --env-file .env.hunt -f compose.production.yml exec db createdb -U dossier dossier
docker compose --env-file .env.hunt -f compose.production.yml exec -T db psql -U dossier -d dossier < hunt.sql
docker compose --env-file .env.hunt -f compose.production.yml start app
```

Saved AI keys are only readable with the same `DOSSIER_SECRET`. Each person can also export their own data in **Settings → Your data**.

## Removing hunt

`docker compose --env-file .env.hunt -f compose.production.yml down` keeps the data. Adding `-v` deletes **everyone's data, for good**.
