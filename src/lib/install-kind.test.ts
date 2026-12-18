import { describe, expect, it } from "vitest";

import { installCommands, installKind } from "./install-kind";

describe("installKind (hunt)", () => {
  it("knows the desktop app, ./hunt.sh and the published image apart", () => {
    expect(installKind({ DOSSIER_DESKTOP_TOKEN: "t", HUNT_INSTALL: "script" })).toBe("desktop");
    expect(installKind({ HUNT_INSTALL: "script" })).toBe("script");
    expect(installKind({ HUNT_INSTALL: "image" })).toBe("image");
    // Any other container: the Dockerfile sets HUNT_INSTALL=image.
    expect(installKind({ HUNT_INSTALL: "something-else" })).toBe("image");
    // No HUNT_INSTALL at all: run without Docker (README, "Run it without Docker").
    expect(installKind({})).toBe("host");
  });

  it("gives each kind the commands that work there, and the desktop app none", () => {
    expect(installCommands("desktop")).toBeNull();
    expect(installCommands("script")).toEqual({
      logs: "./hunt.sh logs",
      showCode: { setup: "./hunt.sh setup-code", reset: "./hunt.sh reset-code" },
      update: ["./hunt.sh update"],
    });
    const image = installCommands("image")!;
    expect(image.logs).toBe("docker compose -f compose.lite.yml logs app");
    expect(image.showCode).toEqual({
      setup: "docker compose -f compose.lite.yml exec app cat /data/setup-code.txt",
      reset: "docker compose -f compose.lite.yml exec app cat /data/reset-code.txt",
    });
    expect(image.update).toEqual(["docker compose -f compose.lite.yml pull", "docker compose -f compose.lite.yml up -d"]);
    for (const command of [image.logs, image.showCode!.setup, image.showCode!.reset, ...image.update]) expect(command).not.toContain("hunt.sh");
    // Without Docker there's nothing to run: the terminal shows the log, and each code is a file to open.
    const host = installCommands("host")!;
    expect(host.logs).toBeNull();
    expect(host.showCode).toBeNull();
    for (const command of host.update) expect(command).not.toMatch(/docker|hunt\.sh/);
  });
});
