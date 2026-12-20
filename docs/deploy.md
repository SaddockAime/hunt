# Run hunt on a server

hunt works on any host that runs a Docker container, keeps it running and gives it a disk that survives restarts. This page says what such a host has to give, what to set, and what to do when something doesn't work. It names no host on purpose: the same steps fit a virtual server, a home server, or a container platform.

**Think first about whether you need a server.** The safest place for your data is your own computer: the [desktop app](../README.md#desktop-app-linux-and-windows), or `./hunt.sh`. A server is for reaching hunt from your phone, or for the job agent and inbox checks to run while your computer is off. On a server, your CV, applications and mail sit on that host's disk, and whoever runs the host can read them. Choose one you trust, and keep it to yourself: hunt has one owner, and a server copy is not a service for other people.

## What the host must give

| Need | Why |
|---|---|
| A container kept running, not started per request | The job agent, the inbox check and the nightly backup run inside hunt on a timer. "Scale to zero" or "stop when idle" must be off. |
| One persistent volume, mounted at `/data` | The database, the password, the setup code and the backups. Without it a restart deletes everything. |
| About 1 GiB of memory | hunt starts Chromium only to print a PDF, and closes it again. |
| HTTPS in front | Sign-in cookies, installing hunt on a phone and the Copy buttons need it. Most hosts end HTTPS for you. |
| An `amd64` or `arm64` machine | Those are the two images published. |

## The image

```
ghcr.io/saddockaime/hunt:1.16.0
```

Name an exact version, as above, rather than `latest`, so the host doesn't change hunt under you. [Releases](https://github.com/SaddockAime/hunt/releases) lists the versions. It listens on port `3000` and answers `GET /api/health` with 200 when it's up.

### Checking the image is the real one

Every version is built by this repository's own workflow, scanned for known vulnerabilities before it gets a tag, and published with a signed statement of where it was built and a list of what it contains. To check that the image you're about to run came from there, with the [GitHub CLI](https://cli.github.com):

```
gh attestation verify oci://ghcr.io/saddockaime/hunt:1.16.0 --owner SaddockAime
```

It fails for an image that wasn't built by this repository. Versions published before this was added have no statement, so it only works for newer ones. To pin an image exactly, use its digest, which the release's workflow run prints: `ghcr.io/saddockaime/hunt@sha256:…`.

## What to set

| Setting | Value | Notes |
|---|---|---|
| `DATABASE_URL` | `file:/data/hunt.db` | The database file, on the volume. |
| `DOSSIER_SECRET` | a long random value, e.g. from `openssl rand -hex 32` | **Set it before the first start**, as the host's secret (not a plain setting that others can read). It unlocks the keys you save in Settings. Without it, hunt makes its own and writes it to `/data/secret`: on the same disk as the data it protects. Keep this value with your backups; lose it and saved keys can't be read. |
| `DOSSIER_PUBLIC_URL` | `https://hunt.example.org` | The address you open hunt at. Links in notifications and sign-in limits use it. |
| `HUNT_TRUST_PROXY` | `1` | Only when `DOSSIER_PUBLIC_URL` isn't set and a proxy is in front. |
| `TZ` | e.g. `Africa/Kigali` | When the nightly backup and the job agent run. |
| `HOSTNAME` | `::` | Only if the host's proxy gets "502 Bad Gateway" while the container looks healthy: see below. |

## First start

1. Start the container and open its address. A new copy shows hunt's front door with **Set up your copy**.
2. It asks for a **setup code**, which only someone who can read the server can see: it's in the container's log, on the line that starts with `First run`, and in the file `/data/setup-code.txt`.
3. Choose your password. Use a long one.
4. In **Settings → Sign-in**, turn on **two-step sign-in**. hunt is on the internet now.

Until you choose a password, anyone who opens the address sees the front door and the setup page, but can't do anything without the code: it works once, and five wrong tries throw it away.

## When something doesn't work

- **"502 Bad Gateway" and the log says hunt started.** The host's proxy reaches the container over IPv6, and hunt listens on IPv4 only. Set `HOSTNAME` to `::`; hunt then answers on both.
- **It stops after a while, and the job agent never runs.** The host stops idle containers. Turn that off: hunt needs to run all the time.
- **Everything is gone after a restart or an update.** The volume isn't mounted at `/data`. hunt warns about it in its log at start-up.
- **The first start takes a minute.** It builds its database and loads the built-in themes before it answers.
- **Saved keys are unreadable after a move.** The new copy has a different `DOSSIER_SECRET`. Use the same one, or enter the keys again.

## Backups

hunt backs up every night to `/data/backups`, but that is the same disk: if the volume goes, they go with it. Some hosts keep no snapshots of a volume at all. So also:

- **Export now and then** from Settings → Data and backups, and keep the file somewhere else.
- Keep `DOSSIER_SECRET` with it.

[install.md](install.md) has how to restore.

## Updating

Take an export first. Then change the version in the image name and redeploy. hunt brings its database up to date when it starts, so keep the volume as it is. Settings → About shows the version that's running.

## Keeping it safe

- Use HTTPS only, and set `DOSSIER_PUBLIC_URL`.
- Turn on two-step sign-in, and use a long password.
- Don't open any other port: hunt needs only its own.
- Keep the log private: it shows the setup code until a password is chosen.
- Pin the version, and read the release notes before you update.
- If your host allows it, run the container with a read-only root filesystem, no extra privileges and no added capabilities. hunt writes only to `/data` (the volume), and its server cache and Chromium need a writable temporary folder. For Docker that is `--read-only --tmpfs /tmp --tmpfs /app/.next/cache --security-opt no-new-privileges --cap-drop ALL`. With these, hunt started, passed its health check and its PDF browser launched, on Docker. Other hosts have their own ways to say the same, and none was tried: if hunt won't start, take these off one at a time.
- Set a memory limit (1 GiB is enough), so one runaway page can't take the whole machine.
- [SECURITY.md](../SECURITY.md) has what hunt does and what it expects of your setup.

## What was tried

The image started and ran on one container platform with a 1 GiB machine and a 1 GB volume: its data survived a redeploy and a restart, a PDF printed, and it stayed up while idle for ten minutes. That is all: a custom domain, a longer idle time and the sign-in limits behind a proxy were not tried. If you find something this page gets wrong for your host, open an issue.

To reach it from your phone, see [remote-access.md](remote-access.md).
