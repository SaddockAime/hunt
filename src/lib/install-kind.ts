// hunt: how this copy of hunt was started, so the pages that tell you what to
// run (the first-run page, the sign-in page, Help, Settings) show the
// command that works here, not one for another kind of install.
//
//   script   ./hunt.sh from a copy of the repository (compose.production.yml)
//   image    the published image with Docker Compose, or any other container: the Dockerfile sets HUNT_INSTALL=image,
//            and the commands are plain Docker Compose
//   host     no HUNT_INSTALL at all: run without Docker, with `corepack yarn
//            dev` (README, "Run it without Docker")

export type InstallKind = "script" | "image" | "host";

export function installKind(source: Record<string, string | undefined> = process.env): InstallKind {
  if (source.HUNT_INSTALL === "script") return "script";
  return source.HUNT_INSTALL ? "image" : "host";
}

const COMPOSE = "docker compose -f compose.production.yml";

export type InstallCommands = {
  /** Shows what hunt is doing. Null without Docker: it's the terminal hunt runs in. */
  logs: string | null;
  /** Shows the setup code for the first account (owner-code.ts). Null without Docker: you open the file. */
  showCode: string | null;
  /** Gets the newest hunt. */
  update: string[];
};

/** The commands for this kind of install. */
export function installCommands(kind: InstallKind): InstallCommands {
  if (kind === "host") {
    return {
      logs: null,
      showCode: null,
      update: ["git pull", "corepack yarn install", "corepack yarn generate", "corepack yarn prisma migrate deploy"],
    };
  }
  if (kind === "script") {
    return {
      logs: "./hunt.sh logs",
      showCode: "./hunt.sh setup-code",
      update: ["./hunt.sh update"],
    };
  }
  return {
    logs: `${COMPOSE} logs app`,
    showCode: `${COMPOSE} exec app cat /data/setup-code.txt`,
    update: [`${COMPOSE} pull`, `${COMPOSE} up -d`],
  };
}
