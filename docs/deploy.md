# Run hunt on a server

hunt works on any host that runs a Docker container, keeps it running and gives it a PostgreSQL database. Whoever runs the host can read the data on it, so choose one you trust.

## What the host must give

| Need | Why |
|---|---|
| A container that stays running | The daily search and the emails run on timers inside hunt. "Stop when idle" must be off |
| A PostgreSQL database | Everyone's data |
| A persistent volume at `/data` | The setup code, downloads and, if you set none, the secret |
| About 1 GB of memory | Chromium prints the PDFs |
| HTTPS in front | Sign-in cookies, the Copy buttons and installing on a phone |
| An `amd64` or `arm64` machine | The two images published |

## The image

```
ghcr.io/saddockaime/hunt:2.1.0
```

Name an exact version, not `latest`, so the host doesn't change hunt under you. It listens on port `3000`, answers `GET /api/health` with 200 when it's up, and applies database changes when it starts.

To check the image was built by this repository, with the [GitHub CLI](https://cli.github.com):

```
gh attestation verify oci://ghcr.io/saddockaime/hunt:2.1.0 --owner SaddockAime
```

## What to set

| Setting | Value |
|---|---|
| `DATABASE_URL` | `postgresql://user:password@host:5432/database` |
| `DOSSIER_SECRET` | At least 32 random characters (`openssl rand -hex 32`), kept as a secret and with your backups. Without it hunt makes one in `/data/secret` |
| `DOSSIER_PUBLIC_URL` | The address people open, e.g. `https://hunt.example.org` |
| `HUNT_SMTP_URL`, `HUNT_MAIL_FROM` | The mail account for password links and notices |
| `HUNT_TRUST_PROXY` | `1`, only when a proxy is in front and `DOSSIER_PUBLIC_URL` isn't set |
| `HOSTNAME` | `::`, only if the host's proxy reaches containers over IPv6 |

## First start

1. Open the address and choose **Set up your copy**.
2. It asks for the setup code: it's in the container's log, on the line starting `First run`, and in `/data/setup-code.txt`.
3. Make your account, then turn on two-step sign-in in **Settings → Sign-in**.

## When something doesn't work

- **"502 Bad Gateway" though the log says hunt started:** set `HOSTNAME` to `::`.
- **The daily search never runs:** the host stops idle containers. Turn that off.
- **Saved AI keys are unreadable after a move:** use the same `DOSSIER_SECRET`.
- **It doesn't start:** the log names the setting or the database problem.

## Backups and updates

Back up the database the way your host offers, and keep a copy elsewhere with `DOSSIER_SECRET`. Before an update, take a backup and read the release notes; then change the version and redeploy.

## Keeping it safe

Use HTTPS only, open no other port and keep the log private. Where the host allows, run with a read-only root filesystem and no added capabilities; hunt writes to `/data`, `/tmp` and `/app/.next/cache`. For Docker: `--read-only --tmpfs /tmp --tmpfs /app/.next/cache --security-opt no-new-privileges --cap-drop ALL`. See [SECURITY.md](../SECURITY.md).

To reach it from a phone, see [remote-access.md](remote-access.md).
