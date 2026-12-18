#!/usr/bin/env bash
# hunt: start your job search on your own computer, with one command.
#
#   ./hunt.sh                  set up (the first time), start hunt and open it
#   ./hunt.sh stop             stop hunt (your data is kept)
#   ./hunt.sh update           get the latest hunt and restart it
#   ./hunt.sh logs             follow hunt's log
#   ./hunt.sh setup-code       show the code that choosing your first password asks for
#   ./hunt.sh reset-code       show the code that "Forgot your password?" on the sign-in page asks for
#   ./hunt.sh reset-password   forget the password (and two-step sign-in), then choose a new one in the browser
#   ./hunt.sh help             this list
#
# It needs Docker (Docker Desktop on macOS and Windows, Docker Engine on
# Linux). On Windows, run it in WSL or Git Bash. Your settings are kept in
# .env.hunt next to this script; your data in Docker volumes.
# HUNT_NO_BROWSER=1 skips opening the browser (on a server, for example).

set -euo pipefail

cd "$(dirname "$0")"

ENV_FILE=".env.hunt"
COMPOSE_FILE="compose.production.yml"

bold=$'\033[1m'; green=$'\033[32m'; red=$'\033[31m'; dim=$'\033[2m'; reset=$'\033[0m'
[ -t 1 ] || { bold=""; green=""; red=""; dim=""; reset=""; }

say() { printf '%s\n' "$*"; }
step() { printf '%s==>%s %s\n' "$bold" "$reset" "$*"; }
fail() { printf '%sError:%s %s\n' "$red" "$reset" "$*" >&2; exit 1; }

compose() { docker compose --env-file "$ENV_FILE" -f "$COMPOSE_FILE" "$@"; }

# Whether HUNT_IMAGE names an image from a registry (it has a "/"), which is
# downloaded, rather than the local one this folder builds.
published_image() { case "$(setting HUNT_IMAGE)" in */*) return 0 ;; *) return 1 ;; esac; }

# ─── Checks ──────────────────────────────────────────────────────────────────

need_docker() {
  command -v curl >/dev/null 2>&1 || fail "curl isn't installed. Install it with your system's package manager, then try again."
  command -v docker >/dev/null 2>&1 || fail "Docker isn't installed. Get Docker Desktop (macOS, Windows) or Docker Engine (Linux): https://docs.docker.com/get-docker/"
  docker compose version >/dev/null 2>&1 || fail "Docker Compose isn't available. Install the Compose plugin: https://docs.docker.com/compose/install/"
  docker info >/dev/null 2>&1 || fail "Docker isn't running, or you can't use it. Start Docker Desktop (or 'sudo systemctl start docker'), and on Linux add yourself to the docker group: https://docs.docker.com/engine/install/linux-postinstall/"
}

# ─── Settings (.env.hunt) ────────────────────────────────────────────────────

setting() { if [ -f "$ENV_FILE" ]; then sed -n "s/^$1=//p" "$ENV_FILE" | tail -n 1; fi; }

random_text() {
  # $1: bytes of randomness. Letters and digits only, so the value needs no quoting.
  if command -v openssl >/dev/null 2>&1; then openssl rand -hex "$1"; else head -c "$1" /dev/urandom | od -An -tx1 | tr -d ' \n'; fi
}

port_in_use() { (exec 3<>"/dev/tcp/127.0.0.1/$1") 2>/dev/null; }

free_port() {
  local port
  for port in $(seq 3000 3100); do
    port_in_use "$port" || { echo "$port"; return; }
  done
  fail "No free port between 3000 and 3100. Set HUNT_PORT in $ENV_FILE to a free one."
}

host_time_zone() {
  local zone=""
  if [ -L /etc/localtime ]; then zone=$(readlink /etc/localtime | sed 's#.*/zoneinfo/##'); fi
  [ -z "$zone" ] && [ -f /etc/timezone ] && zone=$(cat /etc/timezone)
  echo "${zone:-UTC}"
}

make_settings() {
  if [ -f "$ENV_FILE" ]; then return; fi
  step "Making your settings ($ENV_FILE)"
  local port
  port=$(free_port)
  umask 077
  cat > "$ENV_FILE" <<EOF
# hunt's settings, made by ./hunt.sh. Keep this file private: it holds hunt's secrets.
# Changing DOSSIER_SECRET signs you out and makes saved API keys unreadable.
POSTGRES_PASSWORD=$(random_text 24)
DOSSIER_SECRET=$(random_text 32)
# The port hunt opens on, on this computer only: http://localhost:$port
HUNT_PORT=$port
# Your time zone, for the nightly backups at 03:00.
TZ=$(host_time_zone)
EOF
  say "   hunt will open on port $port."
}

# ─── Running ─────────────────────────────────────────────────────────────────

port() { setting HUNT_PORT | grep -E '^[0-9]+$' || echo 3000; }
url() { echo "http://localhost:$(port)"; }

wait_until_ready() {
  local tries=0
  printf '   Waiting for hunt to be ready'
  until curl -fsS -o /dev/null "$(url)/api/health" 2>/dev/null; do
    tries=$((tries + 1))
    if [ "$tries" -gt 120 ]; then
      printf '\n'
      fail "hunt didn't start within 4 minutes. See what happened with: ./hunt.sh logs"
    fi
    printf '.'
    sleep 2
  done
  printf ' %sready%s\n' "$green" "$reset"
}

open_browser() {
  [ -n "${HUNT_NO_BROWSER:-}" ] && return
  if command -v xdg-open >/dev/null 2>&1; then xdg-open "$1" >/dev/null 2>&1 &
  elif command -v open >/dev/null 2>&1; then open "$1"
  elif command -v wslview >/dev/null 2>&1; then wslview "$1"
  elif command -v cmd.exe >/dev/null 2>&1; then cmd.exe /c start "" "$1" >/dev/null 2>&1
  fi
}

# A code from hunt's data folder (setup or reset), or nothing when there's none.
code_in() {
  compose exec -T app cat "/data/$1-code.txt" 2>/dev/null | grep -oE '[A-Z0-9]{4}-[A-Z0-9]{4}' | head -n 1 || true
}

# The page to open: choosing the password, with the setup code filled in, while none is chosen; else hunt itself.
start_page() {
  local code
  code=$(code_in setup)
  if [ -n "$code" ]; then echo "$(url)/first-run?code=$code"; else url; fi
}

show_and_open() {
  local page
  page=$(start_page)
  say ""
  if [[ "$page" == *first-run* ]]; then
    say "${bold}hunt is running.${reset} Choose your password here (the setup code is filled in):"
  else
    say "${bold}hunt is running${reset} at:"
  fi
  say "   $page"
  say ""
  say "${dim}Stop it with ./hunt.sh stop. Your data stays until you start it again.${reset}"
  open_browser "$page"
}

start() {
  need_docker
  make_settings
  local running
  running=$(compose ps --status running --quiet app 2>/dev/null || true)
  if [ -z "$running" ] && port_in_use "$(port)"; then
    fail "Port $(port) is in use by another program. Set HUNT_PORT in $ENV_FILE to a free port, or stop that program."
  fi
  local image
  image=$(setting HUNT_IMAGE)
  if published_image; then
    # HUNT_IMAGE names a published image: nothing to build, Docker downloads it the first time.
    step "Starting hunt from $image"
    compose up -d
  else
    if [ -z "$(docker images -q "${image:-hunt:local}" 2>/dev/null)" ]; then
      step "Building hunt. The first time takes a few minutes; after that it starts in seconds."
    else
      step "Starting hunt"
    fi
    compose up -d --build
  fi
  wait_until_ready
  show_and_open
}

stop() {
  need_docker
  step "Stopping hunt"
  compose stop
  say "Stopped. Your data is kept; ./hunt.sh starts it again."
}

update() {
  need_docker
  if published_image; then
    step "Getting the latest $(setting HUNT_IMAGE)"
    compose pull app || fail "Couldn't download the image. Check your connection, and that HUNT_IMAGE in $ENV_FILE names an image that exists."
    compose up -d
    wait_until_ready
    say "${green}Updated.${reset} $(url)"
    return
  fi
  if [ ! -d .git ]; then
    fail "There's nothing to update from here: this folder isn't a git copy of hunt. Download the newest hunt over it, or set HUNT_IMAGE=ghcr.io/saddockaime/hunt:latest in $ENV_FILE to use the published image, then run ./hunt.sh update again."
  fi
  step "Getting the latest hunt"
  git pull --ff-only || fail "Couldn't update: you have changes of your own here. Commit or stash them, then try again."
  step "Rebuilding and restarting hunt"
  compose up -d --build
  wait_until_ready
  say "${green}Updated.${reset} $(url)"
}

reset_password() {
  need_docker
  [ -f "$ENV_FILE" ] || fail "hunt isn't set up here yet. Run ./hunt.sh first."
  if [ -n "$(setting DOSSIER_PASSWORD)" ]; then
    fail "Your password is set with DOSSIER_PASSWORD in $ENV_FILE. Remove that line, then run ./hunt.sh reset-password again."
  fi
  step "Forgetting the password and two-step sign-in"
  compose up -d
  wait_until_ready
  # Two-step sign-in goes too: whoever lost the password may have lost the phone. Turn it on again in Settings → Sign-in.
  compose exec -T app rm -f /data/password-hash /data/two-step.json
  compose restart app >/dev/null
  wait_until_ready
  show_and_open
}

# Shows the setup or reset code (owner-code.ts).
show_code() {
  need_docker
  [ -f "$ENV_FILE" ] || fail "hunt isn't set up here yet. Run ./hunt.sh first."
  local code
  code=$(code_in "$1")
  if [ -n "$code" ]; then say "Your $1 code: ${bold}$code${reset}"; return; fi
  if [ "$1" = setup ]; then fail "There's no setup code: your password is already chosen. Sign in at $(url)."; fi
  fail "There's no reset code right now. On hunt's sign-in page, choose \"Forgot your password?\" and then \"Make a reset code\", and run this again."
}

case "${1:-start}" in
  start | up) start ;;
  stop | down) stop ;;
  update | upgrade) update ;;
  logs) need_docker; compose logs -f app ;;
  setup-code) show_code setup ;;
  reset-code) show_code reset ;;
  reset-password) reset_password ;;
  help | -h | --help) sed -n '2,16p' "$0" | sed 's/^# \{0,1\}//' ;;
  *) fail "Unknown command: $1. Run ./hunt.sh help to see the commands." ;;
esac
