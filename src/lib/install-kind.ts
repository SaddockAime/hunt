// hunt: how this copy of hunt was started, so the pages that tell you what to
// run (the first-run page, the sign-in page, Help, Settings) show the
// command that works here, not one for another kind of install.
//
//   desktop  the desktop app: no password, no terminal
//   script   ./hunt.sh from a copy of the repository (compose.production.yml)
//   image    the published image with Docker Compose (compose.lite.yml), or
//            anything else: the commands are plain Docker Compose

export type InstallKind = "desktop" | "script" | "image";

export function installKind(source: Record<string, string | undefined> = process.env): InstallKind {
  if (source.DOSSIER_DESKTOP_TOKEN) return "desktop";
  return source.HUNT_INSTALL === "script" ? "script" : "image";
}

const COMPOSE = "docker compose -f compose.lite.yml";

export type InstallCommands = {
  /** Shows what hunt is doing, and the first-run link. */
  logs: string;
  /** Forgets the password and two-step sign-in; the first-run link then chooses a new one. One command a line. */
  resetPassword: string[];
  /** Gets the newest hunt. */
  update: string[];
};

/** The commands for a server install; the desktop app has none (null). */
export function installCommands(kind: InstallKind): InstallCommands | null {
  if (kind === "desktop") return null;
  if (kind === "script") return { logs: "./hunt.sh logs", resetPassword: ["./hunt.sh reset-password"], update: ["./hunt.sh update"] };
  return {
    logs: `${COMPOSE} logs app`,
    resetPassword: [`${COMPOSE} exec app rm -f /data/password-hash /data/two-step.json`, `${COMPOSE} restart app`, `${COMPOSE} logs app`],
    update: [`${COMPOSE} pull`, `${COMPOSE} up -d`],
  };
}
