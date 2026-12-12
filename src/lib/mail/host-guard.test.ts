import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const dns = vi.hoisted(() => ({ lookup: vi.fn() }));
vi.mock("node:dns/promises", () => ({ lookup: dns.lookup }));
const desktop = vi.hoisted(() => ({ on: false }));
vi.mock("@/lib/desktop", () => ({ isDesktopApp: () => desktop.on }));

import { mailServer } from "./host-guard";

// hunt: mail servers are on the internet. One on hunt's own computer or
// network is refused unless whoever runs hunt allows it.

beforeEach(() => {
  dns.lookup.mockReset().mockResolvedValue([{ address: "93.184.216.34", family: 4 }]);
  desktop.on = false;
});
afterEach(() => vi.unstubAllEnvs());

describe("mailServer", () => {
  it("connects to the address a name has now, keeping the name for the certificate", async () => {
    expect(await mailServer("imap.example.com")).toEqual({ host: "93.184.216.34", servername: "imap.example.com" });
  });

  it.each(["127.0.0.1", "169.254.169.254", "10.0.0.5", "192.168.1.20", "localhost", "mail.localhost"])("refuses %s", async (host) => {
    await expect(mailServer(host)).rejects.toThrow("HUNT_ALLOW_LOCAL_MAIL=1");
    expect(dns.lookup).not.toHaveBeenCalled();
  });

  it("refuses a name that points at the local network, even beside a public address", async () => {
    dns.lookup.mockResolvedValue([
      { address: "93.184.216.34", family: 4 },
      { address: "192.168.1.20", family: 4 },
    ]);
    await expect(mailServer("mail.example.com")).rejects.toThrow("local network");
    dns.lookup.mockResolvedValue([{ address: "::1", family: 6 }]);
    await expect(mailServer("mail.example.com")).rejects.toThrow("local network");
  });

  it("leaves a name that isn't found to the connection, which says so", async () => {
    dns.lookup.mockRejectedValue(Object.assign(new Error("not found"), { code: "ENOTFOUND" }));
    expect(await mailServer("nowhere.example.com")).toEqual({ host: "nowhere.example.com" });
  });

  it("allows local servers with the switch, and in the desktop app", async () => {
    vi.stubEnv("HUNT_ALLOW_LOCAL_MAIL", "1");
    expect(await mailServer("127.0.0.1")).toEqual({ host: "127.0.0.1" });
    vi.unstubAllEnvs();
    desktop.on = true;
    expect(await mailServer("192.168.1.20")).toEqual({ host: "192.168.1.20" });
    expect(dns.lookup).not.toHaveBeenCalled();
  });
});
