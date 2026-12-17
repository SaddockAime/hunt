import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

import { MockProvider } from "@/lib/ai/providers/mock";
import type { OutgoingMail } from "@/lib/google/mime";
import { createTestClient, resetDatabase } from "@/test/db";

import type { IncomingMail } from "./incoming";

// hunt: an application sent from an IMAP/SMTP mailbox, and the employer's
// reply found by the mailbox check and linked to it, against a test
// database. The mail servers are mocked; everything else is real.

const db = vi.hoisted(() => ({ client: undefined as ReturnType<typeof createTestClient> | undefined }));
vi.mock("@/lib/prisma", async () => {
  const { createTestClient } = await import("@/test/db");
  db.client = createTestClient();
  return { prisma: db.client };
});
vi.mock("@/lib/env", () => ({ env: { DOSSIER_SECRET: "s".repeat(40), DOSSIER_DATA_DIR: "/tmp" } }));
const provider = vi.hoisted(() => ({ current: undefined as unknown }));
vi.mock("@/lib/ai", () => ({ getAiProvider: async () => provider.current }));
vi.mock("@/lib/ai/config", () => ({ isAiConfigured: async () => true }));
vi.mock("@/lib/ai/task-options", () => ({ loadTaskOptions: async () => ({ creativity: "BALANCED", strict: true, language: null }) }));
vi.mock("@/lib/pdf/render", () => ({ renderPdf: async () => new Uint8Array([37, 80, 68, 70]) }));
vi.mock("@/lib/notifications/notify", () => ({ emit: vi.fn(async () => 0) }));
vi.mock("@/lib/time-zone", () => ({ userTimeZone: async () => "Europe/Berlin", lastKnownTimeZone: async () => "Europe/Berlin" }));

const servers = vi.hoisted(() => ({ sent: [] as OutgoingMail[], inbox: [] as IncomingMail[], cursors: [] as (string | null)[] }));
vi.mock("./smtp", () => ({ sendSmtp: vi.fn(async (_settings: unknown, mail: OutgoingMail) => void servers.sent.push(mail)), testSmtp: vi.fn() }));
vi.mock("./imap", () => ({
  fetchNewMail: vi.fn(async (_settings: unknown, cursor: string | null) => {
    servers.cursors.push(cursor);
    return { mails: servers.inbox, cursor: "7:42" };
  }),
  testImap: vi.fn(),
}));

import { emit } from "@/lib/notifications/notify";
import { sendApplicationEmail, sendReply } from "@/lib/google/send";

import { loadMailAccount, saveImapAccount } from "./account";
import { checkMailboxNow, mailboxRefusesSignIn, syncMailbox } from "./sync";

const prisma = () => db.client!;

beforeEach(async () => {
  await resetDatabase(prisma());
  servers.sent = [];
  servers.inbox = [];
  servers.cursors = [];
  vi.mocked(emit).mockClear();
  await saveImapAccount({ email: "Jane@Example.com", imapHost: "imap.example.com", imapPort: 993, smtpHost: "smtp.example.com", smtpPort: 465, username: "jane@example.com", password: "app-password" });
  await prisma().profileField.create({ data: { key: "name", value: "Jane Doe" } });
  await prisma().application.create({
    data: {
      id: "nw",
      company: "Northwind Logistics",
      role: "Product Designer",
      status: "DRAFT",
      postingText: "Apply to careers@northwind.example.",
      documents: {
        create: [
          { kind: "EMAIL", units: [{ id: "to", label: "Recipient", text: "careers@northwind.example" }, { id: "subject", label: "Subject", text: "Application: Product Designer" }, { id: "body", label: "Message", text: "Dear team,\n\nI'm applying.\n\nJane" }] },
          { kind: "RESUME", units: [] },
        ],
      },
    },
  });
  provider.current = new MockProvider({
    reply: () => ({ kind: "INTERVIEW", summary: "Invites you to a call.", questions: ["When are you free?"], confirmedTime: null, unrelated: false }),
  });
});

afterAll(async () => prisma().$disconnect());

const reply = (to: OutgoingMail, overrides: Partial<IncomingMail> = {}): IncomingMail => ({
  id: "imap:<reply-1@northwind.example>",
  threadId: `mail-thread:${to.messageId}`,
  from: "Anna Keller <a.keller@northwind.example>",
  to: "jane@example.com",
  subject: "Re: Application: Product Designer",
  messageId: "<reply-1@northwind.example>",
  text: "Thanks, Jane. Could we talk on Tuesday?",
  date: new Date(),
  outgoing: false,
  inInbox: true,
  noise: false,
  ...overrides,
});

describe("a mailbox in Settings → Mailbox (hunt)", () => {
  it("sends the application by SMTP from the mailbox, and keeps it under its own thread", async () => {
    const result = await sendApplicationEmail("nw");
    expect(result.attachments).toHaveLength(1);
    expect(servers.sent).toHaveLength(1);
    const [mail] = servers.sent;
    expect(mail.from).toBe("Jane Doe <jane@example.com>");
    expect(mail.messageId).toMatch(/^<hunt-[0-9a-f]+@example\.com>$/);
    const application = await prisma().application.findUniqueOrThrow({ where: { id: "nw" } });
    expect(application).toMatchObject({ status: "SENT", emailThreadId: `mail-thread:${mail.messageId}` });
    const outgoing = await prisma().emailMessage.findFirstOrThrow({ where: { applicationId: "nw", direction: "OUTGOING" } });
    expect(outgoing).toMatchObject({ gmailId: `imap:${mail.messageId}`, fromAddress: "jane@example.com" });
  });

  it("finds the employer's reply in the thread, links it, has it read, and says it arrived", async () => {
    await sendApplicationEmail("nw");
    servers.inbox = [reply(servers.sent[0])];
    expect(await syncMailbox({ notify: true })).toEqual({ fetched: 1, kept: 1, read: 1 });
    const kept = await prisma().emailMessage.findFirstOrThrow({ where: { direction: "INCOMING" } });
    expect(kept).toMatchObject({ applicationId: "nw", kind: "INTERVIEW", summary: "Invites you to a call.", suggestedStatus: "INTERVIEW" });
    expect(emit).toHaveBeenCalledWith("reply.arrived", expect.objectContaining({ applicationId: "nw", from: "Anna Keller" }));
    expect(await loadMailAccount()).toMatchObject({ cursor: "7:42", syncProblem: null, lastSyncAt: expect.any(Date) });

    // The next check carries on from the cursor, and mail hunt has isn't read twice.
    expect(await syncMailbox()).toEqual({ fetched: 0, kept: 0, read: 0 });
    expect(servers.cursors).toEqual([null, "7:42"]);
  });

  it("answers the reply in the same thread", async () => {
    await sendApplicationEmail("nw");
    const first = servers.sent[0];
    servers.inbox = [reply(first)];
    await syncMailbox();
    const kept = await prisma().emailMessage.findFirstOrThrow({ where: { direction: "INCOMING" } });
    await sendReply(kept.id, "Hi Anna,\n\nTuesday works.\n\nJane");
    const answer = servers.sent[1];
    expect(answer).toMatchObject({ inReplyTo: "<reply-1@northwind.example>", references: first.messageId, subject: "Re: Application: Product Designer" });
    expect(await prisma().emailMessage.findFirstOrThrow({ where: { gmailId: `imap:${answer.messageId}` } })).toMatchObject({ threadId: `mail-thread:${first.messageId}`, applicationId: "nw" });
  });

  it("keeps a failed check on the mailbox, for Settings", async () => {
    const { fetchNewMail } = await import("./imap");
    const { MailError } = await import("./errors");
    vi.mocked(fetchNewMail).mockRejectedValueOnce(new MailError("The mail server refused the user name or password."));
    vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(syncMailbox()).rejects.toThrow("refused");
    expect(await loadMailAccount()).toMatchObject({ syncProblem: "The mail server refused the user name or password." });
  });

  it("waits to check again after the server refused the password, until it's changed or a check is asked for", async () => {
    const { fetchNewMail } = await import("./imap");
    const { MailError } = await import("./errors");
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await mailboxRefusesSignIn()).toBe(false);
    vi.mocked(fetchNewMail).mockRejectedValueOnce(new MailError("The mail server refused the user name or password.", undefined, { problem: "revoked" }));
    await expect(syncMailbox()).rejects.toThrow("refused");
    expect(await mailboxRefusesSignIn()).toBe(true);
    // Only a different password lifts it: a new one saved, or a check that works.
    await saveImapAccount({ email: "Jane@Example.com", imapHost: "imap.example.com", imapPort: 993, smtpHost: "smtp.example.com", smtpPort: 465, username: "jane@example.com", password: "new-password" });
    expect(await mailboxRefusesSignIn()).toBe(false);
  });

  it("doesn't wait after a server that was only slow", async () => {
    const { fetchNewMail } = await import("./imap");
    const { MailError } = await import("./errors");
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(fetchNewMail).mockRejectedValueOnce(new MailError("The IMAP server didn't answer on that port.", undefined, { transient: true }));
    await expect(syncMailbox()).rejects.toThrow("didn't answer");
    expect(await mailboxRefusesSignIn()).toBe(false);
    expect(await checkMailboxNow()).toMatchObject({ fetched: 0 });
  });

  it("stops having replies read when the AI refuses every one, says so on the mailbox, and keeps the mail", async () => {
    const { AiError } = await import("@/lib/ai/errors");
    await sendApplicationEmail("nw");
    servers.inbox = [reply(servers.sent[0]), { ...reply(servers.sent[0]), id: "imap:<reply-2@northwind.example>", messageId: "<reply-2@northwind.example>" }];
    provider.current = new MockProvider({ reply: () => { throw AiError.of("auth", "401"); } });
    vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(await syncMailbox()).toEqual({ fetched: 2, kept: 2, read: 0 });
    expect(await prisma().emailMessage.count({ where: { direction: "INCOMING" } })).toBe(2);
    expect(await loadMailAccount()).toMatchObject({ syncProblem: expect.stringContaining("replies couldn't be read by the AI: The server didn't accept the API key") });
  });
});
