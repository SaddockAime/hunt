import { describe, expect, it } from "vitest";

import { installCommands, installKind } from "./install-kind";

describe("installKind (hunt)", () => {
  it("knows ./hunt.sh, the published image and no Docker apart", () => {
    expect(installKind({ HUNT_INSTALL: "script" })).toBe("script");
    expect(installKind({ HUNT_INSTALL: "image" })).toBe("image");
    // Any other container: the Dockerfile sets HUNT_INSTALL=image.
    expect(installKind({ HUNT_INSTALL: "something-else" })).toBe("image");
    // No HUNT_INSTALL at all: run without Docker (README, "Run it without Docker").
    expect(installKind({})).toBe("host");
  });

  it("gives each kind the commands that work there", () => {
    expect(installCommands("script")).toEqual({ logs: "./hunt.sh logs", showCode: "./hunt.sh setup-code", update: ["./hunt.sh update"] });
    const image = installCommands("image");
    expect(image).toEqual({
      logs: "docker compose -f compose.production.yml logs app",
      showCode: "docker compose -f compose.production.yml exec app cat /data/setup-code.txt",
      update: ["docker compose -f compose.production.yml pull", "docker compose -f compose.production.yml up -d"],
    });
    for (const command of [image.logs, image.showCode, ...image.update]) expect(command).not.toContain("hunt.sh");
    // Without Docker there's nothing to run: the terminal shows the log, and the code is a file to open.
    const host = installCommands("host");
    expect(host.logs).toBeNull();
    expect(host.showCode).toBeNull();
    for (const command of host.update) expect(command).not.toMatch(/docker|hunt\.sh/);
  });
});
