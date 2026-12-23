<p align="center">
  <img src="src/app/icon.svg" alt="" width="80" height="80">
</p>

<h1 align="center">hunt</h1>

<p align="center">
  Your job search, on your own computer: find jobs in Rwanda, across Africa and anywhere remote, get a tailored CV and cover letter for each one, and track every application. Free without any AI, sharper with one. You press Send yourself, unless you turn on autopilot.
</p>

<p align="center">
  <a href="LICENSE"><img alt="License: AGPL-3.0" src="https://img.shields.io/badge/license-AGPL--3.0-blue"></a>
  <img alt="Next.js 16" src="https://img.shields.io/badge/Next.js-16-000000?logo=nextdotjs">
</p>

## Start here: the easy way

No commands to type, and nothing else to install:

1. Open the [latest release](https://github.com/SaddockAime/hunt/releases/latest) and download the file for your computer: the `.exe` for **Windows**, or the `.AppImage` for **Linux**.
2. Open the file you downloaded. On Windows a blue box may say "Windows protected your PC": that's because hunt is free and isn't signed by a company. Choose **More info**, then **Run anyway**.
3. When hunt asks where to keep your data, choose **On this computer**.
4. The setup guide walks you through the rest, one question at a time. You can skip anything and come back later.

On a Mac, or to use hunt from your phone too, run it with Docker: see [Which devices](#which-devices).

## What it saves you

- **Hours of searching:** one search reaches every job source you switch on, and the job agent searches for you each morning and keeps only what fits.
- **A blank page for every application:** a CV and cover letter tailored to each posting, from your own facts, in the posting's language and the usual style of letters there.
- **Typing the same things into every form:** your details and your answers to the usual questions, a click away to copy.
- **Losing track:** every application, where it stands, what you sent, and what needs you this week.
- **Scams:** every posting is checked for the signs of a fake job before you spend time on it.

hunt never sends an application on its own unless you turn on **autopilot**, and even then only what you approve, after a wait in which you can stop it.

## What hunt does

- **One profile, every CV:** write it once, or import an existing resume (PDF, Word or Markdown), and print a clean base resume in one of twelve themes.
- **Documents without a job:** make a resume and cover letter for a kind of role ("Programme officer, health, Kigali"), with or without a posting to aim at, and keep them in a list. They aren't applications: nothing is tracked or sent from there, and one click turns a set into a Draft application when you find the role. See [docs/documents.md](docs/documents.md).
- **Find jobs:** ReliefWeb (NGO, UN and development jobs in every country), Himalayas and We Work Remotely (remote jobs, many open to Rwanda), MyJobMag Kenya, company boards (Greenhouse, Lever, Ashby, Workable, Recruitee, Teamtailor and BambooHR, starting with ones that hire in Rwanda and East Africa, such as African Leadership University, One Acre Fund and Cellulant) and remote feeds from the portal catalog, plus JSearch and Adzuna if you add their free keys. The same job from several sources shows once.
- **A job agent that never applies:** up to five saved searches, run once a day. It scores what's new against your profile and keeps the best for you to review: Apply, Later or Skip, by keyboard if you like.
- **A scam check on every posting:** hunt reads each posting's wording for the signs of a fake job, such as a fee to apply, a request for bank details, ID copies or codes, pay by mobile money or crypto, or contact only over WhatsApp, and says "Likely a scam" or "Check before you apply" with the posting's own words. The job agent never scores or drafts a likely scam. **Check this employer** reads the employer's own website and how old its web address is, and **Never show this company** keeps a company out for good. It works without AI, and it can't prove an employer is real: it shows you what there is to see.
- **A tailored CV and cover letter for each job,** using only facts from your profile. What the posting asks for and you don't have is shown as a gap, never made up. Documents can be in English, French, Swahili, Kinyarwanda and more.
- **Writing that reads like you wrote it:** letters and emails follow the usual way of writing them in each language: French letters close with "Veuillez agréer…", German ones with "Mit freundlichen Grüßen". hunt leaves out the stock phrases that give AI writing away ("passionate about", "leverage", "I am thrilled to"), and marks any that slip in with **Reads as generic** and a plainer way to say it. Paste a letter you wrote yourself under **Your writing voice**, and drafts follow your style.
- **Ready to send:** the employer's page, both PDFs, and your details a click away to copy into their form. Then **Mark as sent**. Without autopilot, hunt never sends anything for you.
- **To apply, one after another:** every draft you've approved waits in one list, the soonest closing date first. **Start applying** goes through them one at a time: check the posting, open the employer's page, attach the PDFs, copy what the form asks for, then **I applied**. You apply yourself each time; hunt only records that you did, and how.
- **Less typing:** write the answers forms always ask for (salary, notice period, right to work) once, and copy each with a click where you apply. hunt keeps each job's closing date, from the job source or the posting's own words: Positions says "Closes in 3 days" and can sort by it, the job agent puts what closes soon first and skips what has closed, and the dashboard's calendar shows the days your drafts must go out by. Before you spend time on an application, hunt looks once at the posting's page and says if it has gone. A second application to the same company says what you sent there before. A follow-up is filled in from a template you write once.
- **Autopilot, if you want it (off until you turn it on):** in Settings → Job agent, let hunt send the applications you approve. Each one waits a few minutes first (you choose how long), so you can stop it on **To apply**. It sends at most the number a day you choose, only for postings that cover enough of what they ask, never for one the scam check or **Check this employer** flags, and never one you approved before turning it on. Email applications go out from your connected Gmail or mailbox with your PDFs. In the desktop app, it can also fill in and submit forms on Greenhouse, Lever, Ashby, Workable, Recruitee and Teamtailor, in a hidden window that is never signed in anywhere: it submits only a form it filled in completely, and leaves any form with a sign-in, an “I'm not a robot” check or a question it can't answer filled in for you to finish. It ticks a box saying you read the employer's privacy notice only if you let it, and never any other box. Forms on BambooHR, SmartRecruiters and other sites stay yours to fill in. The dashboard's **Autopilot today** says what went out and what needs you.
- **Always know where you applied:** each application keeps its record: when you approved it, when you sent it and how. **Where I applied** lists everything you sent, and downloads it as a CSV file for a spreadsheet. If you use hunt from Claude, Claude can't mark an application as sent: it can only say so, and hunt asks you to confirm.
- **Track everything:** a board from draft to offer, and a dashboard with your week-by-week progress and what's worth a look next.
- **The whole journey of each application:** its stages across the top, each with the day it got there, and one timeline of everything that happened: when you approved and sent it, replies, follow-ups, interviews and the offer. No Gmail needed: log a reply with **They replied** and a follow-up with **I followed up**.
- **What's working:** the dashboard counts what you sent by where you found the job, who started the application (you or the job agent) and how you sent it, with how many heard back and reached an interview.
- **Free without AI, or with any key:** without AI, hunt gives a basic match score worked out on your computer, and letters and follow-ups from templates you write once. Paste a key from Anthropic, OpenAI, OpenRouter, Groq or Google Gemini (several have free plans), or run a local model, for tailored drafts and sharper scores.
- **Your data stays with you:** in a database on your own computer, with nightly backups. No usage ping, no account, no cloud.
- **On your phone too:** a tab bar and menu on small screens, application cards instead of tables, and the apply session full-screen with its buttons in reach of your thumb. Install it on your home screen; nothing of yours is kept on the phone. [docs/remote-access.md](docs/remote-access.md) shows how to reach your hunt from your phone.
- **Easy to run anywhere:** a published image for Intel/AMD and ARM servers, one container with nothing to set, guided Google setup, two-step sign-in for a server on the internet, a **Get started** list on the dashboard and **Help** in plain words.

Optional extras, in Settings: your mailbox (Gmail, Outlook or any provider), Google Calendar, notifications, and using hunt from Claude through its MCP connector.

## Which devices

| On | How | What to know |
|---|---|---|
| **A computer's browser** (Windows, macOS, Linux) | Run hunt with Docker (`./hunt.sh`, below) and open it in any current browser. Or [without Docker](#run-it-without-docker), from the source with Node and PostgreSQL. | The full app. Docker is the easy way on a Mac. |
| **A phone or tablet** | Open your hunt in the phone's browser and add it to the home screen ([guide](docs/remote-access.md)). | It needs a hunt running on a computer or server that the phone can reach over HTTPS. Nothing is stored on the phone, and there's no app-store app. |
| **The desktop app** (Linux, and Windows on Intel or AMD) | Download it from the [latest release](https://github.com/SaddockAime/hunt/releases/latest). No Docker. | No macOS build yet, and none for ARM. It isn't code-signed, so Windows warns the first time. It runs only while it's open, and a phone can't reach it. See [Desktop app](#desktop-app-linux-and-windows). |

## What you need

To run it with Docker (to run it without, see [Run it without Docker](#run-it-without-docker)):

- [Docker](https://docs.docker.com/get-docker/): Docker Desktop on macOS and Windows, or Docker Engine with the Compose plugin on Linux.
- `git` and `curl`.
- About 2 GB of free memory, and a few GB of disk for the build.
- On Windows, run the commands in WSL or Git Bash.

## Run it with one command

```bash
git clone https://github.com/SaddockAime/hunt.git
cd hunt
./hunt.sh
```

`./hunt.sh` does everything:

1. It checks that Docker is installed and running.
2. It makes your settings file, `.env.hunt`, with fresh secrets, your time zone, and the first free port from 3000 to 3100.
3. It builds hunt and starts it. The first build takes a few minutes; after that hunt starts in seconds.
4. It opens your browser on a one-time link to choose your password.

Then the setup guide walks you through choosing an AI (or **Continue without AI**), your profile and your job sources.

| Command | What it does |
|---|---|
| `./hunt.sh` | Starts hunt, and sets it up the first time |
| `./hunt.sh stop` | Stops it. Your data is kept |
| `./hunt.sh update` | Gets the latest hunt and restarts it |
| `./hunt.sh logs` | Shows what hunt is doing (Ctrl+C to stop watching) |
| `./hunt.sh reset-code` | Shows the code that **Forgot your password?** asks for |
| `./hunt.sh reset-password` | Lets you choose a new password |
| `./hunt.sh help` | Lists these commands |

## Open it in your browser

hunt is a website that runs on your own computer. Once it's running, open it in any browser at:

```
http://localhost:3000
```

Use the port `./hunt.sh` printed if it isn't 3000. It's the `HUNT_PORT` line in `.env.hunt`. Bookmark it; hunt keeps running in the background until you stop it or restart your computer, and `./hunt.sh` starts it again.

- **The first time,** `./hunt.sh` opens the page to choose your password, with the setup code filled in. After that, sign in at `http://localhost:<port>`.
- **If no browser opens** (on a server, in WSL without a desktop, or with `HUNT_NO_BROWSER=1 ./hunt.sh`), open the printed address yourself. The page asks for the setup code: `./hunt.sh setup-code` shows it.
- **Another port:** change `HUNT_PORT` in `.env.hunt`, then run `./hunt.sh` again.
- **Only you can reach it:** hunt listens on `localhost` only, so other computers on your network can't open it.
- **From your phone or another computer:** [docs/remote-access.md](docs/remote-access.md) shows three ways in (Tailscale, Cloudflare Tunnel, or a server's HTTPS), and how to install hunt on your phone's home screen.

## Get the most out of hunt

The setup guide asks for the essentials. These are the settings that make the biggest difference afterwards, roughly in order:

1. **Profile: the levels you're applying for, and where you want to work.** Scoring and the job agent wait until the levels are set. Where you want to work (on-site, hybrid or remote, how far from your city, and whether you'd move) decides which jobs count as a fit.
2. **Settings → AI provider** (optional). Without AI, you get the basic match score and letters from your template. With AI, you get tailored CVs and letters and sharper scores. Google Gemini, Groq and OpenRouter have free plans; the setup guide says what each may do with your data. A local model (see below) keeps everything on your computer.
3. **Settings → Documents:** write your **cover letter template** once. It's what applications without AI use. Choose the default tone, and the language for documents (the posting's own, by default).
4. **Settings → Job search:** turn on your sources and add their free keys:
   - **ReliefWeb:** NGO, UN and development jobs, strong in Rwanda and across Africa. Free, but it needs an app name that ReliefWeb approves, which can take a few days. Request it early.
   - **Himalayas** (remote jobs, filtered to the ones open to people in your country), **We Work Remotely**, **MyJobMag Kenya** and **FreeHire:** free, with no key.
   - **Greenhouse, Lever, Ashby, Workable, Recruitee, Teamtailor and BambooHR:** the job boards of companies you choose, free, with no key. Most start with a list of boards that hire in Rwanda and East Africa (Lever's, Recruitee's and Teamtailor's start empty); add a company by pasting its board's name or link in Settings → Job search. Switched off until you switch them on.
   - **Adzuna:** a free developer key, with no card.
   - **JSearch** (LinkedIn, Indeed and more): a free plan from OpenWeb Ninja, with a small number of searches each month.
   - **Browse portals:** more company boards and remote job feeds from the catalog.
5. **Settings → Scoring:** the basic scorer is free and runs on your computer. Your AI, OpenRouter, OpenAI Decisions or Jev score more sharply.
6. **Settings → Job agent:** off until you turn it on.
   - Save up to five searches, such as the kinds of role you want, remote work, and your city.
   - Choose the hour it runs (07:00 by default) and the lowest score worth showing you (half, by default).
   - It scores up to 15 new postings a run. It can also prepare up to 3 drafts for the best ones (off by default).
   - It never applies: you review its finds on the Agent screen.
7. **Settings → Notifications:** have the agent's finds come to you, by email (your mail provider's SMTP), on your phone through [ntfy](https://ntfy.sh), or to a webhook.
8. **Settings → Mailbox** or **Settings → Google** (optional): connect any mailbox with an app password, Outlook and Microsoft 365 with Microsoft's sign-in ([guide](docs/mailbox.md)), or Gmail and Calendar with your own Google OAuth client. You can then send applications from your own address, see employers' replies next to each application, and keep interviews in step with your calendar.
9. **Settings → Data and backups:** export everything now and then, and keep the file somewhere safe.

## Desktop app (Linux and Windows)

hunt also comes as a desktop app, for people who'd rather not use Docker. Download it from the [latest release](https://github.com/SaddockAime/hunt/releases/latest): the `.AppImage` or `.deb` for Linux, or the `.exe` installer for Windows. When it starts, it asks where to keep your data:

- **On this computer:** the app runs hunt itself, with your data in a single file in the app's folder. There's nothing else to install, and no password: the app signs itself in.
- **On my server:** the app opens a hunt you already run, such as one started with `./hunt.sh` (`http://localhost:3000`), in its own window.

What to know before you choose it:

- **Windows warns the first time.** The installer isn't code-signed, so SmartScreen says "Windows protected your PC". Choose **More info**, then **Run anyway**. Download it only from this repository's releases.
- **It works while it's open.** With your data on this computer, the job agent, inbox checks, notifications and the nightly backup run only while the app is open. For those to run around the clock, use Docker on a computer that stays on.
- **A phone can't reach it.** It listens on this computer only and has no password, so there's nothing to open from another device. To use hunt on your phone too, run it with Docker and follow [docs/remote-access.md](docs/remote-access.md).
- **No macOS or ARM build yet, and no automatic update:** Help → Download the latest version takes you to the newest release. On a Mac, run hunt with Docker.

## Run it by hand with Docker Compose

If you'd rather not use `./hunt.sh`, these are the same steps it takes. In the `hunt` folder:

**1. Make the settings file** `.env.hunt`:

```bash
cat > .env.hunt <<EOF
POSTGRES_PASSWORD=$(openssl rand -hex 24)
DOSSIER_SECRET=$(openssl rand -hex 32)
HUNT_PORT=3000
TZ=Africa/Kigali
EOF
chmod 600 .env.hunt
```

Set `TZ` to your own time zone; nightly backups run at 03:00 in it.

**2. Build and start it:**

```bash
docker compose --env-file .env.hunt -f compose.production.yml up -d --build
```

**3. Choose your password:** open `http://localhost:<port>`. It asks for the setup code, which this shows:

```bash
docker compose --env-file .env.hunt -f compose.production.yml exec app cat /data/setup-code.txt
```

The other commands:

```bash
docker compose --env-file .env.hunt -f compose.production.yml stop      # stop, keeping your data
docker compose --env-file .env.hunt -f compose.production.yml start     # start again
docker compose --env-file .env.hunt -f compose.production.yml logs -f app
```

## Run it without Docker

hunt runs straight from the source, on your own Node and PostgreSQL. This is the same app: nothing is left out. It runs as long as the terminal is open, and it's the way to run it when you can't or don't want to use Docker.

**You need:** `git`, [Node.js 24](https://nodejs.org/) (Yarn comes with it, through `corepack`), and a PostgreSQL server you can reach. About 2 GB of free memory.

**1. Get the code and install it:**

```bash
git clone https://github.com/SaddockAime/hunt.git
cd hunt
cp .env.example .env
corepack yarn install && corepack yarn generate
```

**2. Make a database for hunt** in your PostgreSQL, for example `createdb hunt`, or in `psql`: `CREATE DATABASE hunt;`. Use a database made only for hunt.

**3. Fill in `.env`.** Three lines matter, and the rest of the file is optional:

```bash
DATABASE_URL="postgresql://USER:PASSWORD@localhost:5432/hunt"
DOSSIER_SECRET=            # at least 32 random characters: openssl rand -base64 32
DOSSIER_DATA_DIR=./data-local   # where your password, backups and exports are kept (git-ignored)
```

Leave `DOSSIER_PASSWORD` empty: you choose your password in the browser on the first run. `DOSSIER_SECRET` also encrypts your saved AI keys, so keep it, and don't change it later, or the saved keys have to be entered again.

**4. Set up the database and start hunt:**

```bash
corepack yarn prisma migrate deploy && corepack yarn prisma db seed
corepack yarn dev
```

Open [http://localhost:3000](http://localhost:3000). The first time, it asks you to choose your password, with a setup code: the terminal shows it (`First run: … Your setup code: ABCD-EFGH`), and it's also in `data-local/setup-code.txt`. After that, sign in at `http://localhost:3000`. Stop hunt with Ctrl+C, and start it again with `corepack yarn dev`; your data stays in PostgreSQL and in `data-local`.

**To update:** `git pull`, then `corepack yarn install && corepack yarn generate && corepack yarn prisma migrate deploy`, then start it again.

Good to know:

- **PDFs:** the CV and letter PDFs are printed by Chromium, which isn't installed with the rest. Run `corepack yarn playwright install --only-shell chromium` once (on Linux it may also ask for system libraries: `sudo corepack yarn playwright install-deps chromium`).
- **Docker made files in the folder?** If you've also run hunt with Docker from this folder, `node_modules` and `.next` may belong to root: `sudo chown -R $USER:$USER node_modules .next` once.
- **Both ways at once:** the Docker stack also reads `.env.docker` when it exists, and what's there wins over `.env` inside its containers, so the two ways of running hunt can have their own settings. [DEVELOPMENT.md](DEVELOPMENT.md#running-without-docker-or-with-a-different-env) has the details, and how to use an SQLite file instead of PostgreSQL.
- **A different port:** `corepack yarn dev --port 3001`.
- **The job agent, inbox checks and the nightly backup** run inside hunt, so they run only while it's running. For those around the clock, keep it running on a computer that stays on.

## Using a local AI model

To keep everything on your own computer, run a model locally:

- **Ollama, inside hunt:** add `COMPOSE_PROFILES=ai` to `.env.hunt` and run `./hunt.sh` again. Pull a model with `docker compose --env-file .env.hunt -f compose.production.yml exec ollama ollama pull qwen2.5:7b`, then choose **Local model** in Settings → AI provider, with the address `http://ollama:11434`.
- **Ollama or LM Studio already on your computer:** in Settings → AI provider, choose **Local model** with `http://host.docker.internal:11434` (Ollama), or **LM Studio** with `http://host.docker.internal:1234`.

## Your data and backups

- Everything is kept in Docker volumes (`hunt_pgdata` and `hunt_data`), not in this folder. `./hunt.sh stop` and `./hunt.sh update` keep it.
- hunt makes a full backup every night at 03:00 and keeps 14 days of them. Settings → Data and backups exports everything as one file, and imports it again.
- **Keep `.env.hunt` private and safe.** It holds hunt's secrets. Changing `DOSSIER_SECRET` signs you out and makes saved API keys unreadable.
- To remove hunt and **all its data:** `docker compose --env-file .env.hunt -f compose.production.yml down -v`.

## Updating

Settings → About tells you when a new version is out. Your data stays, whichever way you run hunt:

| You run hunt with | To update |
|---|---|
| `./hunt.sh` | `./hunt.sh update`. It pulls the latest code with git and rebuilds; with `HUNT_IMAGE` set to a published image, it downloads that instead. |
| The published image (`compose.lite.yml`) | `docker compose -f compose.lite.yml pull`, then `docker compose -f compose.lite.yml up -d` |
| The desktop app | Help → Download the latest version, then install it over the old one. It doesn't update itself. |

## Troubleshooting

- **"Docker isn't running":** start Docker Desktop, or run `sudo systemctl start docker` on Linux. On Linux, also [add yourself to the `docker` group](https://docs.docker.com/engine/install/linux-postinstall/), then log out and in again.
- **"Port … is in use":** another program has hunt's port. Set `HUNT_PORT` in `.env.hunt` to a free one, and run `./hunt.sh` again.
- **"hunt didn't start within 4 minutes":** `./hunt.sh logs` shows why. A first build on a slow connection can take longer; run `./hunt.sh` again.
- **The page doesn't load:** check that hunt is running (`docker ps` shows `hunt-app-1`) and that you're using the port from `.env.hunt`.
- **Forgot your password:** choose **Forgot your password?** on the sign-in page, then **Make a reset code**. hunt writes a one-time code to `reset-code.txt` in its data folder (`data-local` without Docker); with `./hunt.sh`, `./hunt.sh reset-code` shows it, and the page says how otherwise. Enter it with a new password, within 15 minutes. Two-step sign-in is turned off too; turn it on again in Settings → Sign-in. If the password is set with `DOSSIER_PASSWORD`, change that line instead. `./hunt.sh reset-password` still works as a last resort.
- **Without Docker, "refuses to start":** the terminal says which variable in `.env` to fix: `DOSSIER_SECRET` shorter than 32 characters, `DATABASE_URL` that can't connect, or a `DOSSIER_PASSWORD` that isn't a password hash. For a database that can't connect, check that PostgreSQL is running and the name, user and password in `DATABASE_URL`.
- **"Couldn't update":** you changed files in this folder. Commit or stash them (`git stash`), then `./hunt.sh update` again.

## On a server

The quickest way is the published image in one container, with nothing to build or set:

```bash
docker compose -f compose.lite.yml up -d
docker compose -f compose.lite.yml exec app cat /data/setup-code.txt   # the setup code the first page asks for
```

With a domain, add `compose.caddy.yml` for HTTPS from Let's Encrypt. [docs/install.md](docs/install.md) has both, what hunt needs to run, and why serverless platforms can't run it. To run it on a container host or platform, [docs/deploy.md](docs/deploy.md) lists what the host must give and what to set. `./hunt.sh` works on a server too: start it with `HUNT_NO_BROWSER=1 ./hunt.sh`. Either way, turn on two-step sign-in in Settings → Sign-in once hunt can be reached from the internet. See [SECURITY.md](SECURITY.md).

## Known limitations

- On a phone, the main screens, the apply session and the application cards fit the screen; writing and editing documents is still easier on a computer.
- One user: one password, no accounts.
- Run one copy of hunt per database.
- The scam check reads English and French wording. It can miss a scam and can warn about a real job, so read its reasons, and never pay to apply.

## Privacy and security

hunt sends nothing about you anywhere on its own. What leaves your computer goes to the AI and job sources you choose. The update check asks this repository's GitHub releases, and you can turn it off. [PRIVACY.md](PRIVACY.md) has every detail. [SECURITY.md](SECURITY.md) covers how your data is protected and how to report a problem privately.

## Development

To work on hunt itself, see [DEVELOPMENT.md](DEVELOPMENT.md). The development stack (`docker compose up`, the `hunt-dev` project on port 3000) runs side by side with the one `./hunt.sh` starts.

**Forking hunt?** Point [`src/lib/releases.ts`](src/lib/releases.ts) at your repository. That's where the update check and the sidebar's links come from.

## License and credits

hunt is free software under the [GNU Affero General Public License v3.0](LICENSE). You may use, change and share it; if you run a changed version for others over a network, you must offer them its source code.

hunt is built on [Dossier](https://github.com/AienTech/dossier) by the Dossier contributors, under the same license. That's why some settings are still named `DOSSIER_…`. Code ported from other projects is credited in [NOTICE](NOTICE).
