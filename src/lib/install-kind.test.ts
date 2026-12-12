import { describe, expect, it } from "vitest";

import { installCommands, installKind } from "./install-kind";

describe("installKind (hunt)", () => {
  it("knows the desktop app, ./hunt.sh and the published image apart", () => {
    expect(installKind({ DOSSIER_DESKTOP_TOKEN: "t", HUNT_INSTALL: "script" })).toBe("desktop");
    expect(installKind({ HUNT_INSTALL: "script" })).toBe("script");
    expect(installKind({ HUNT_INSTALL: "image" })).toBe("image");
    // Started some other way: plain Docker Compose commands are the safest thing to show.
    expect(installKind({})).toBe("image");
  });

  it("gives each kind the commands that work there, and the desktop app none", () => {
    expect(installCommands("desktop")).toBeNull();
    expect(installCommands("script")).toEqual({ logs: "./hunt.sh logs", resetPassword: ["./hunt.sh reset-password"], update: ["./hunt.sh update"] });
    const image = installCommands("image")!;
    expect(image.logs).toBe("docker compose -f compose.lite.yml logs app");
    expect(image.update).toEqual(["docker compose -f compose.lite.yml pull", "docker compose -f compose.lite.yml up -d"]);
    expect(image.resetPassword[0]).toContain("rm -f /data/password-hash /data/two-step.json");
    for (const command of [...image.resetPassword, ...image.update]) expect(command).not.toContain("hunt.sh");
  });
});
