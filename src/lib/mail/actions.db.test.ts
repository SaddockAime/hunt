import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

import { createTestClient, resetDatabase } from "@/test/db";

// hunt: Settings → Mailbox's actions and the inbox's "Check now" against the
// test database, signed in, with the mail servers mocked.

const db = vi.hoisted(() => ({ client: undefined as ReturnType<typeof createTestClient> | undefined }));
vi.mock("@/lib/prisma", async () => {
  const { createTestClient } = await import("@/test/db");
  db.client = createTestClient();
  return { prisma: db.client };
});
vi.mock("@/lib/auth/session", () => ({
  getSession: async () => ({ persistent: false, issuedAt: new Date(), expiresAt: new Date(Date.now() + 60_000) }),
}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("@/lib/env", () => ({ env: { DOSSIER_SECRET: "s".repeat(40), DOSSIER_DATA_DIR: "/tmp" } }));
vi.mock("@/lib/log", () => ({ logServerError: vi.fn() }));
vi.mock("@/lib/jobs/runner", () => ({ defineJob: <T,>(definition: T) => definition, findUnfinishedJobs: async () => [], startJob: async () => "job-1" }));

const servers = vi.hoisted(() => ({ imap: [] as { imapHost: string; password: string }[], smtp: [] as { smtpHost: string; password: string }[] }));
vi.mock("./imap", () => ({ testImap: vi.fn(async (settings: { imapHost: string; password: string }) => void servers.imap.push(settings)), fetchNewMail: vi.fn() }));
vi.mock("./smtp", () => ({ testSmtp: vi.fn(async (settings: { smtpHost: string; password: string }) => void servers.smtp.push(settings)), sendSmtp: vi.fn() }));
const checks = vi.hoisted(() => ({ mailbox: vi.fn(), gmail: vi.fn() }));
vi.mock("./sync", () => ({ checkMailboxNow: checks.mailbox }));
vi.mock("@/lib/google/sync", () => ({ checkInboxNow: checks.gmail }));
const google = vi.hoisted(() => ({ connection: { status: "not-connected" } as Record<string, unknown> }));
vi.mock("@/lib/google/account", () => ({ googleConnection: async () => google.connection, disconnectGoogle: vi.fn() }));

import { checkInbox } from "@/lib/google/actions";
import { GoogleError } from "@/lib/google/errors";
import { logServerError } from "@/lib/log";
import { loadSettings, saveSettings } from "@/lib/settings-data";

import { loadMailAccount, mailSecret, saveImapAccount } from "./account";
import { checkMailbox, disconnectMailbox, saveMailbox, saveMicrosoftClient, testMailbox } from "./actions";
import { MailError } from "./errors";
import { testImap } from "./imap";

const prisma = () => db.client!;
const form = { email: "jane@example.com", imapHost: "imap.example.com", imapPort: 993, smtpHost: "smtp.example.com", smtpPort: 465, username: "jane@example.com", password: "" };
const connected = { status: "connected", email: "jane@gmail.com", canRead: true, canSend: true, signInProblem: null, syncProblem: null, lastSyncAt: null };

beforeEach(async () => {
  await resetDatabase(prisma());
  servers.imap = [];
  servers.smtp = [];
  checks.mailbox.mockReset().mockResolvedValue({ fetched: 2, kept: 1, read: 1 });
  checks.gmail.mockReset().mockResolvedValue({ fetched: 3, kept: 2, read: 2, unread: 0 });
  google.connection = { status: "not-connected" };
  vi.mocked(testImap).mockClear();
  vi.mocked(logServerError).mockClear();
});
afterAll(() => prisma().$disconnect());

describe("saveMailbox", () => {
  it("signs in to both servers, then saves the mailbox with its password encrypted", async () => {
    expect(await saveMailbox({ ...form, password: "abcd efgh ijkl mnop" })).toMatchObject({ ok: true });
    expect(servers.imap[0]).toMatchObject({ imapHost: "imap.example.com", password: "abcdefghijklmnop" });
    expect(servers.smtp[0]).toMatchObject({ smtpHost: "smtp.example.com", password: "abcdefghijklmnop" });
    const saved = (await loadMailAccount())!;
    expect(saved.secretEnc).not.toContain("abcdefghijklmnop");
    expect(mailSecret(saved)).toBe("abcdefghijklmnop");
  });

  it("asks for a password the first time, and saves nothing when a server says no", async () => {
    expect(await saveMailbox(form)).toMatchObject({ ok: false, error: "Enter the app password." });
    vi.mocked(testImap).mockRejectedValueOnce(new MailError("The mail server refused the user name or password.", "NO [AUTH] internal words"));
    expect(await saveMailbox({ ...form, password: "wrong" })).toMatchObject({ ok: false, error: "The mail server refused the user name or password." });
    expect(await loadMailAccount()).toBeNull();
    // What the server itself said goes to the log, not to the browser.
    expect(String(vi.mocked(logServerError).mock.calls[0][1])).toContain("internal words");
  });

  it("keeps the saved password while the servers and user name stay the same", async () => {
    await saveImapAccount({ ...form, password: "saved-password" });
    expect(await saveMailbox({ ...form, email: "jane.doe@example.com" })).toMatchObject({ ok: true });
    expect(servers.imap[0].password).toBe("saved-password");
    expect((await loadMailAccount())!.email).toBe("jane.doe@example.com");
  });

  it.each([{ imapHost: "imap.elsewhere.example" }, { smtpHost: "smtp.elsewhere.example" }, { imapPort: 143 }, { smtpPort: 587 }, { username: "someone-else" }])(
    "never sends the saved password to a changed server or user name: %o",
    async (change) => {
      await saveImapAccount({ ...form, password: "saved-password" });
      expect(await saveMailbox({ ...form, ...change })).toMatchObject({ ok: false, error: "Enter the app password again: the server or user name changed." });
      expect(servers.imap).toEqual([]);
      expect(servers.smtp).toEqual([]);
      expect((await loadMailAccount())!.imapHost).toBe("imap.example.com");
      // With the password typed again, the change goes through.
      expect(await saveMailbox({ ...form, ...change, password: "typed-again" })).toMatchObject({ ok: true });
      expect(servers.imap[0].password).toBe("typed-again");
    },
  );

  it("refuses a server's name with a scheme, a port or a path", async () => {
    for (const imapHost of ["imap://imap.example.com", "imap.example.com:993", "imap.example.com/inbox", ""]) {
      expect(await saveMailbox({ ...form, imapHost, password: "p" })).toMatchObject({ ok: false });
    }
    expect(servers.imap).toEqual([]);
  });
});

describe("the connected mailbox", () => {
  beforeEach(() => saveImapAccount({ ...form, password: "saved-password" }));

  it("tests both servers again, and keeps a failure for Settings", async () => {
    expect(await testMailbox({})).toMatchObject({ ok: true });
    expect(servers.imap).toHaveLength(1);
    expect(servers.smtp).toHaveLength(1);
    vi.mocked(testImap).mockRejectedValueOnce(new MailError("The IMAP server didn't answer on that port."));
    expect(await testMailbox({})).toMatchObject({ ok: false, error: "The IMAP server didn't answer on that port." });
    expect((await loadMailAccount())!.syncProblem).toBe("The IMAP server didn't answer on that port.");
  });

  it("checks now, and says when a check is already running", async () => {
    expect(await checkMailbox({})).toMatchObject({ ok: true });
    checks.mailbox.mockResolvedValue(null);
    expect(await checkMailbox({})).toMatchObject({ ok: true });
    expect(checks.mailbox).toHaveBeenCalledTimes(2);
  });

  it("disconnects, forgetting the password", async () => {
    expect(await disconnectMailbox({})).toMatchObject({ ok: true });
    expect(await loadMailAccount()).toBeNull();
    expect(await testMailbox({})).toMatchObject({ ok: false, error: "Connect your mailbox first." });
  });

  it("saves the Microsoft app registration with its secret encrypted, and removes it", async () => {
    await saveMicrosoftClient({ id: " app-id ", secret: { action: "set", value: "client-secret" } });
    const saved = await loadSettings();
    expect(saved.microsoftClientId).toBe("app-id");
    expect(saved.microsoftClientSecretEnc).toBeTruthy();
    expect(saved.microsoftClientSecretEnc).not.toContain("client-secret");
    await saveMicrosoftClient({ id: "", secret: { action: "clear" } });
    expect(await loadSettings()).toMatchObject({ microsoftClientId: null, microsoftClientSecretEnc: null });
  });
});

describe("checkInbox", () => {
  it("says what to connect when nothing is", async () => {
    expect(await checkInbox({})).toMatchObject({ ok: false, error: expect.stringContaining("Connect Gmail (Settings → Google) or your mailbox") });
  });

  it("checks Gmail and the mailbox, and adds up what they found", async () => {
    google.connection = connected;
    await saveImapAccount({ ...form, password: "p" });
    expect(await checkInbox({})).toMatchObject({ ok: true, data: { fetched: 5, kept: 3, read: 3, unread: 0 } });
  });

  it("still checks the mailbox when Gmail fails, and says which one failed", async () => {
    google.connection = connected;
    await saveImapAccount({ ...form, password: "p" });
    checks.gmail.mockRejectedValue(new GoogleError("unavailable", "Google didn't answer."));
    const result = await checkInbox({});
    expect(result).toMatchObject({ ok: true, data: { kept: 1 } });
    expect(checks.mailbox).toHaveBeenCalled();

    checks.mailbox.mockRejectedValue(new MailError("The IMAP server didn't answer on that port."));
    expect(await checkInbox({})).toMatchObject({ ok: false, error: "Gmail couldn't be checked: Google didn't answer. Your mailbox couldn't be checked: The IMAP server didn't answer on that port." });
  });

  it("reads nothing while Read replies is off", async () => {
    google.connection = connected;
    await saveImapAccount({ ...form, password: "p" });
    await saveSettings({ gmailRead: false });
    expect(await checkInbox({})).toMatchObject({ ok: false, error: "Reading replies is off. Turn on Read replies in Settings first." });
    expect(checks.gmail).not.toHaveBeenCalled();
    expect(checks.mailbox).not.toHaveBeenCalled();
  });

  it("checks only the mailbox without Google, and says when a check is already running", async () => {
    await saveImapAccount({ ...form, password: "p" });
    expect(await checkInbox({})).toMatchObject({ ok: true, data: { fetched: 2, kept: 1 } });
    expect(checks.gmail).not.toHaveBeenCalled();
    checks.mailbox.mockResolvedValue(null);
    expect(await checkInbox({})).toMatchObject({ ok: true, data: null });
  });
});
