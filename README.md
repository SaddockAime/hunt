<p align="center">
  <img src="src/app/icon.svg" alt="" width="80" height="80">
</p>

<h1 align="center">hunt</h1>

<p align="center">
  Say what work you want, see jobs, get a resume and cover letter made for each one, and track what you sent. One copy serves many people, each with their own account. You send every application yourself.
</p>

<p align="center">
  <a href="LICENSE"><img alt="License: AGPL-3.0" src="https://img.shields.io/badge/license-AGPL--3.0-blue"></a>
  <img alt="Next.js 16" src="https://img.shields.io/badge/Next.js-16-000000?logo=nextdotjs">
</p>

## What hunt does

- **Profile:** fill it in, or import your CV (PDF, Word or Markdown). It prints a clean base resume in ready-made themes.
- **Jobs:** one search asks every job source switched on and shows each job once. For Rwanda it also links to local job sites, which hunt doesn't read. Or paste any posting you've found.
- **Daily search:** up to five saved searches run once a day, score what's new and keep the best for you to look at.
- **Scam check:** warns about signs of a fake job, such as a fee to apply. **Check this employer** reads the employer's own website.
- **Tailored documents:** a resume, cover letter and email for each job, from your own facts only. What the posting asks for and you don't have is shown as a gap.
- **Ready to send:** the employer's page or an email for your own mail app, the PDFs, and your details a click away to copy. Then **I applied**.
- **Tracking:** a board from draft to offer, interviews, follow-ups and what's working.
- **Without AI:** reading your CV, search, a basic match score, and a resume, letter and email from templates. **With your own AI key** (Gemini and Groq have free plans): tailored documents and sharper scores.

hunt never sends an application or presses Submit.

## Run it with one command

You need [Docker](https://docs.docker.com/get-docker/) (Docker Desktop, or Docker Engine with the Compose plugin), `git`, `curl`, about 2 GB of free memory and a few GB of disk for the build. On Windows, use WSL or Git Bash.

```bash
git clone https://github.com/SaddockAime/hunt.git
cd hunt
./hunt.sh
```

It makes `.env.hunt` with fresh secrets and a free port from 3000 to 3100, builds hunt, starts it with PostgreSQL, and opens your browser. The first build takes a few minutes.

| Command | What it does |
|---|---|
| `./hunt.sh` | Starts hunt, and sets it up the first time |
| `./hunt.sh stop` | Stops it. Your data is kept |
| `./hunt.sh update` | Gets the latest hunt and restarts it |
| `./hunt.sh logs` | Follows hunt's log |
| `./hunt.sh setup-code` | Shows the code that making the first account asks for |
| `./hunt.sh help` | Lists these commands |

### The first account, and everyone after

The first account runs the copy (the admin). Making it asks for a setup code that only someone with access to the server can read; `./hunt.sh` fills it in for you.

Others make their own account with an invite code from **Settings → People**, or without one once you turn on **Anyone can create an account**.

hunt listens on `localhost` only. To reach it from a phone, or to let others in, see [docs/remote-access.md](docs/remote-access.md) or, for a server with a domain, [docs/install.md](docs/install.md).

## Get the most out of hunt

1. **Profile:** set the levels you're applying for and where you want to work. Scoring and the daily search wait for the levels.
2. **Settings → AI key** (optional): paste your own key. It's stored encrypted, for your account only.
3. **Settings → Documents:** write your cover letter and follow-up templates, and paste a sample of your own writing.
4. **Jobs:** turn on **Look for me every day**, and change what and when in **Settings → Daily search**.
5. **Settings → Job sources** (admin, for everyone): switch sources on. ReliefWeb (needs an app name that ReliefWeb approves), Himalayas, We Work Remotely, MyJobMag Kenya, FreeHire and company boards (Greenhouse, Lever, Ashby, Workable, Recruitee, Teamtailor, BambooHR); JSearch and Adzuna with their free keys.

## Run it without Docker

You need `git`, [Node.js 24](https://nodejs.org/) (Yarn comes with it, through `corepack`) and a PostgreSQL server.

```bash
git clone https://github.com/SaddockAime/hunt.git
cd hunt
cp .env.example .env
corepack yarn install && corepack yarn generate
```

Make an empty database for hunt, then set in `.env`:

```bash
DATABASE_URL="postgresql://USER:PASSWORD@localhost:5432/hunt"
DOSSIER_SECRET=                  # at least 32 random characters: openssl rand -base64 32
DOSSIER_DATA_DIR=./data-local    # downloads and the setup code (git-ignored)
```

```bash
corepack yarn prisma migrate deploy && corepack yarn prisma db seed
corepack yarn dev
```

Open [http://localhost:3000](http://localhost:3000). The setup code is printed in the terminal and saved in `data-local/setup-code.txt`. For PDFs, run `corepack yarn playwright install --only-shell chromium` once (Linux may also need `sudo corepack yarn playwright install-deps chromium`).

To update: `git pull`, `corepack yarn install && corepack yarn generate && corepack yarn prisma migrate deploy`, then start it again.

## Your data

Everything is in two Docker volumes, `hunt_pgdata` (the database) and `hunt_data`. Back up the database: see [docs/install.md](docs/install.md#backups). Each person can export their own data in **Settings → Your data**, delete it, or delete their account.

Keep `.env.hunt` private. Changing `DOSSIER_SECRET` signs everyone out and makes saved AI keys and two-step sign-in unreadable.

To remove hunt and **all its data**: `docker compose --env-file .env.hunt -f compose.production.yml down -v`.

## Updating

`./hunt.sh update` pulls the latest code and rebuilds, or downloads the newest image when `HUNT_IMAGE` in `.env.hunt` names a published one. Read the [release notes](https://github.com/SaddockAime/hunt/releases) first; [2.0.0 breaks with 1.x](docs/releases/v2.0.0.md).

## Troubleshooting

- **"Docker isn't running":** start Docker Desktop, or `sudo systemctl start docker`. On Linux, also [add yourself to the `docker` group](https://docs.docker.com/engine/install/linux-postinstall/).
- **"Port … is in use":** set `HUNT_PORT` in `.env.hunt` to a free one.
- **"hunt didn't start within 4 minutes":** `./hunt.sh logs` shows why.
- **Forgot your password:** choose **Forgot your password?** on the sign-in page. hunt mails a link that works for an hour. On a copy without email, the link is written to the server's log, and the admin can also make one in **Settings → People**.
- **hunt refuses to start:** the log names the setting to fix.
- **"Couldn't update":** you changed files in this folder. Commit or stash them, then try again.

## On a server

[docs/install.md](docs/install.md) covers a server with its own domain and HTTPS, email, and backups. [docs/deploy.md](docs/deploy.md) lists what any container host must give.

## Known limitations

- hunt runs as one program: one copy per database.
- It doesn't send applications or fill in forms.
- Writing and editing documents is easier on a computer than on a phone.
- The scam check reads English and French. It can miss a scam and can warn about a real job.

## Privacy and security

hunt has no tracking and reports nothing to its makers. [PRIVACY.md](PRIVACY.md) lists what is kept and who receives it. [SECURITY.md](SECURITY.md) covers how it's protected and how to report a problem privately.

## Development

See [DEVELOPMENT.md](DEVELOPMENT.md). Forking? Point [`src/lib/releases.ts`](src/lib/releases.ts) at your repository.

## License and credits

hunt is free software under the [GNU Affero General Public License v3.0](LICENSE). If you run a changed version for others over a network, you must offer them its source code.

hunt is built on [Dossier](https://github.com/AienTech/dossier) by the Dossier contributors, under the same license, which is why some settings are named `DOSSIER_…`. Code ported from other projects is credited in [NOTICE](NOTICE).
