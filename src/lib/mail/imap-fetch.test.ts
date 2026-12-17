import { beforeEach, describe, expect, it, vi } from "vitest";

// hunt: the inbox check over IMAP against a fake server: what's new since
// the last check, in order, with nothing passed over in a busy inbox.

type Options = { host: string; servername?: string; port: number; secure: boolean; doSTARTTLS?: boolean };
const server = vi.hoisted(() => ({
  uids: [] as number[],
  validity: BigInt(7),
  options: undefined as unknown,
  connect: undefined as Error | undefined,
  /** UIDs whose text can't be downloaded; `dropped` also takes the connection down with it. */
  brokenText: [] as number[],
  dropped: false,
  searches: [] as unknown[],
  fetched: [] as string[],
  loggedOut: 0,
}));

vi.mock("imapflow", () => ({
  ImapFlow: class {
    mailbox: { uidValidity: bigint; uidNext: number } | false = false;
    constructor(options: unknown) {
      server.options = options;
    }
    on() {}
    async connect() {
      if (server.connect) throw server.connect;
    }
    async logout() {
      server.loggedOut++;
    }
    close() {}
    get usable() {
      return !server.dropped;
    }
    async getMailboxLock() {
      this.mailbox = { uidValidity: server.validity, uidNext: Math.max(0, ...server.uids) + 1 };
      return { release() {} };
    }
    async search(query: { uid?: string; since?: Date }) {
      server.searches.push(query);
      if (!query.uid) return [...server.uids];
      const from = Number(query.uid.split(":")[0]);
      // As IMAP does: "n:*" always includes the last message, even below n.
      const found = server.uids.filter((uid) => uid >= from);
      return found.length > 0 ? found : server.uids.slice(-1);
    }
    async fetchAll(range: string) {
      server.fetched.push(range);
      return range.split(",").map((uid) => ({
        seq: Number(uid),
        uid: Number(uid),
        envelope: {
          date: new Date("2026-12-10T09:00:00Z"),
          subject: `Mail ${uid}`,
          messageId: `<m${uid}@northwind.example>`,
          from: [{ name: "Anna Keller", address: "a.keller@northwind.example" }],
          to: [{ address: "jane@example.com" }],
        },
        flags: new Set<string>(),
        bodyStructure: Number(uid) % 2 ? { type: "text/plain" } : { type: "multipart/alternative", childNodes: [{ part: "1", type: "text/html" }] },
      }));
    }
    async download(uid: string, part: string) {
      if (server.brokenText.includes(Number(uid))) throw new Error("BAD part");
      const text = part === "1" && Number(uid) % 2 === 0 ? `<p>Hello <b>${uid}</b></p>` : `Hello ${uid}`;
      return { content: (async function* () {
        yield Buffer.from(text);
      })() };
    }
  },
}));
vi.mock("./host-guard", () => ({ mailServer: async (host: string) => ({ host: "203.0.113.7", servername: host }) }));

import { fetchNewMail, testImap } from "./imap";

const settings = { imapHost: "imap.example.com", imapPort: 993, username: "jane@example.com", password: "app-password", email: "jane@example.com" };
const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, index) => from + index);

beforeEach(() => {
  server.uids = [];
  server.validity = BigInt(7);
  server.connect = undefined;
  server.brokenText = [];
  server.dropped = false;
  server.searches = [];
  server.fetched = [];
  server.loggedOut = 0;
});

describe("fetchNewMail", () => {
  it("reads a busy inbox of 450 mails in three checks, oldest first, with none skipped", async () => {
    server.uids = range(1, 450);
    const first = await fetchNewMail(settings, null);
    expect(first.mails).toHaveLength(200);
    expect(first.mails[0].messageId).toBe("<m1@northwind.example>");
    expect(first.cursor).toBe("7:200");

    const second = await fetchNewMail(settings, first.cursor);
    expect(second.mails).toHaveLength(200);
    expect(second.mails[0].messageId).toBe("<m201@northwind.example>");
    expect(second.cursor).toBe("7:400");

    const third = await fetchNewMail(settings, second.cursor);
    expect(third.mails.map((mail) => mail.messageId)).toEqual(range(401, 450).map((uid) => `<m${uid}@northwind.example>`));
    expect(third.cursor).toBe("7:450");

    const seen = new Set([...first.mails, ...second.mails, ...third.mails].map((mail) => mail.id));
    expect(seen.size).toBe(450);
  });

  it("asks only for what came after the last check, and for nothing when nothing did", async () => {
    server.uids = range(1, 12);
    expect(await fetchNewMail(settings, "7:12")).toEqual({ mails: [], cursor: "7:12" });
    expect(server.searches).toEqual([]);

    server.uids = range(1, 14);
    const next = await fetchNewMail(settings, "7:12");
    expect(server.searches).toEqual([{ uid: "13:*" }]);
    expect(next.mails.map((mail) => mail.subject)).toEqual(["Mail 13", "Mail 14"]);
    expect(next.cursor).toBe("7:14");
  });

  it("starts over with the last few weeks when the server renumbered the inbox", async () => {
    server.uids = range(1, 3);
    server.validity = BigInt(8);
    const result = await fetchNewMail(settings, "7:900");
    expect(server.searches[0]).toEqual({ since: expect.any(Date) });
    expect(result.mails).toHaveLength(3);
    expect(result.cursor).toBe("8:3");
  });

  it("reads each mail's text, turning HTML into text", async () => {
    server.uids = [1, 2];
    const { mails } = await fetchNewMail(settings, null);
    expect(mails[0].text).toBe("Hello 1");
    expect(mails[1].text).toContain("Hello 2");
    expect(mails[1].text).not.toContain("<b>");
  });

  it("connects to the checked address with TLS, and signs out after", async () => {
    await testImap(settings);
    expect(server.options as Options).toMatchObject({ host: "203.0.113.7", servername: "imap.example.com", port: 993, secure: true });
    await testImap({ ...settings, imapPort: 143 });
    expect(server.options as Options).toMatchObject({ port: 143, secure: false, doSTARTTLS: true });
    expect(server.loggedOut).toBe(2);
  });

  it("says what went wrong in words, keeping the server's own out of the message", async () => {
    server.connect = Object.assign(new Error("no"), { authenticationFailed: true });
    await expect(testImap(settings)).rejects.toThrow("refused the user name or password");
    server.connect = Object.assign(new Error("dns"), { code: "ENOTFOUND" });
    await expect(testImap(settings)).rejects.toThrow("That IMAP server wasn't found.");
    server.connect = Object.assign(new Error("refused"), { code: "ECONNREFUSED" });
    await expect(testImap(settings)).rejects.toThrow("didn't answer on that port");
    server.connect = Object.assign(new Error("odd"), { responseText: "NO [internal-host-4] go away" });
    const error = (await testImap(settings).catch((caught: unknown) => caught)) as { message: string; detail?: string };
    expect(error.message).toBe("Reading mail didn't work. Check the IMAP server and port, then try again.");
    expect(error.detail).toBe("NO [internal-host-4] go away");
  });

  it("keeps a mail whose text the server can't give, without its text, instead of stalling every check after it", async () => {
    server.uids = [1, 2, 3];
    server.brokenText = [2];
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { mails, cursor } = await fetchNewMail(settings, null);
    expect(mails.map((mail) => [mail.subject, mail.text])).toEqual([["Mail 1", "Hello 1"], ["Mail 2", ""], ["Mail 3", "Hello 3"]]);
    expect(cursor).toBe("7:3");
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("1 mail's text couldn't be read"));
    warn.mockRestore();
  });

  it("fails the whole check when the connection itself is gone, to be asked again from the same place", async () => {
    server.uids = [1, 2];
    server.brokenText = [1];
    server.dropped = true;
    await expect(fetchNewMail(settings, null)).rejects.toThrow();
  });

  it("calls a refused password a revoked sign-in, so scheduled checks wait, and a certificate problem a certificate problem", async () => {
    server.connect = Object.assign(new Error("no"), { authenticationFailed: true });
    await expect(testImap(settings)).rejects.toMatchObject({ problem: "revoked" });
    server.connect = Object.assign(new Error("self-signed certificate"), { code: "DEPTH_ZERO_SELF_SIGNED_CERT" });
    await expect(testImap(settings)).rejects.toThrow("failed on its certificate or settings");
    server.connect = Object.assign(new Error("reset"), { code: "ECONNRESET" });
    await expect(testImap(settings)).rejects.toMatchObject({ flags: { transient: true } });
  });
});
