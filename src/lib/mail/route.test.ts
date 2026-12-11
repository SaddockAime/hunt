import { beforeEach, describe, expect, it, vi } from "vitest";

import { googleConnection } from "@/lib/google/account";
import { sendMail } from "@/lib/google/gmail";

import { loadMailAccount, recordMailCheck } from "./account";
import { MailError } from "./errors";
import { sendMicrosoft } from "./microsoft";
import { deliver, requireSendingRoute, sendingRoute } from "./route";
import { sendSmtp } from "./smtp";

// hunt: which mailbox sends, and how a mail sent by SMTP or Microsoft keeps
// its thread, with every mailbox mocked.

vi.mock("@/lib/google/account", () => ({ googleConnection: vi.fn() }));
vi.mock("@/lib/google/gmail", () => ({ sendMail: vi.fn() }));
vi.mock("./account", () => ({ loadMailAccount: vi.fn(), mailSecret: () => "app-password", recordMailCheck: vi.fn() }));
vi.mock("./microsoft", () => ({ sendMicrosoft: vi.fn() }));
vi.mock("./smtp", () => ({ sendSmtp: vi.fn() }));

const gmail = { status: "connected", email: "jane@gmail.com", canSend: true, canRead: true, canUseCalendar: false, signInProblem: null, syncProblem: null, lastSyncAt: null };
const imapAccount = { kind: "IMAP", email: "jane@example.com", smtpHost: "smtp.example.com", smtpPort: 465, username: "jane@example.com" };

beforeEach(() => {
  vi.mocked(googleConnection).mockReset().mockResolvedValue({ status: "disconnected" } as never);
  vi.mocked(loadMailAccount).mockReset().mockResolvedValue(null);
  vi.mocked(sendMail).mockReset().mockResolvedValue({ id: "g1", threadId: "gt1" });
  vi.mocked(sendSmtp).mockReset().mockResolvedValue();
  vi.mocked(sendMicrosoft).mockReset().mockResolvedValue();
  vi.mocked(recordMailCheck).mockReset().mockResolvedValue();
});

describe("sendingRoute", () => {
  it("sends with Gmail when it may, else from the mailbox, else with Gmail to say what to fix", async () => {
    vi.mocked(googleConnection).mockResolvedValue(gmail as never);
    vi.mocked(loadMailAccount).mockResolvedValue(imapAccount as never);
    expect(await sendingRoute()).toEqual({ kind: "gmail", address: "jane@gmail.com" });

    vi.mocked(googleConnection).mockResolvedValue({ ...gmail, canSend: false } as never);
    expect(await sendingRoute()).toEqual({ kind: "imap", address: "jane@example.com" });
    vi.mocked(loadMailAccount).mockResolvedValue({ ...imapAccount, kind: "MICROSOFT", email: "jane@outlook.com" } as never);
    expect(await sendingRoute()).toEqual({ kind: "microsoft", address: "jane@outlook.com" });

    vi.mocked(loadMailAccount).mockResolvedValue(null);
    expect(await sendingRoute()).toEqual({ kind: "gmail", address: "jane@gmail.com" });
  });

  it("says how to connect one when there's none", async () => {
    await expect(requireSendingRoute()).rejects.toThrow("Connect Gmail (Settings → Google) or your mailbox (Settings → Mailbox)");
  });
});

describe("deliver", () => {
  const mail = { from: "Jane Doe <jane@example.com>", to: "careers@northwind.example", subject: "Application", body: "Dear team," };

  it("starts a thread of its own Message-ID, on the sender's domain", async () => {
    vi.mocked(loadMailAccount).mockResolvedValue(imapAccount as never);
    const sent = await deliver({ kind: "imap", address: "jane@example.com" }, mail);
    const outgoing = vi.mocked(sendSmtp).mock.calls[0][1];
    expect(outgoing.messageId).toMatch(/^<hunt-[0-9a-f]{24}@example\.com>$/);
    expect(sent).toEqual({ id: `imap:${outgoing.messageId}`, threadId: `mail-thread:${outgoing.messageId}` });
    expect(vi.mocked(sendSmtp).mock.calls[0][0]).toEqual({ smtpHost: "smtp.example.com", smtpPort: 465, username: "jane@example.com", password: "app-password" });
  });

  it("answers in the thread, with its first message leading References", async () => {
    vi.mocked(loadMailAccount).mockResolvedValue({ ...imapAccount, kind: "MICROSOFT" } as never);
    const sent = await deliver({ kind: "microsoft", address: "jane@outlook.com" }, { ...mail, inReplyTo: "<reply@northwind.example>" }, { threadId: "mail-thread:<hunt-1@outlook.com>" });
    const outgoing = vi.mocked(sendMicrosoft).mock.calls[0][0];
    expect(outgoing).toMatchObject({ inReplyTo: "<reply@northwind.example>", references: "<hunt-1@outlook.com>" });
    expect(sent.threadId).toBe("mail-thread:<hunt-1@outlook.com>");
    expect(sent.id).toBe(`ms:${outgoing.messageId}`);
  });

  it("keeps a Gmail thread for Gmail only", async () => {
    await deliver({ kind: "gmail", address: "jane@gmail.com" }, mail, { threadId: "gt1" });
    expect(sendMail).toHaveBeenCalledWith(mail, { threadId: "gt1" });
    await deliver({ kind: "gmail", address: "jane@gmail.com" }, mail, { threadId: "mail-thread:<hunt-1@example.com>" });
    expect(sendMail).toHaveBeenLastCalledWith(mail, { threadId: undefined });
  });

  it("keeps a failure on the mailbox, for Settings", async () => {
    vi.mocked(loadMailAccount).mockResolvedValue(imapAccount as never);
    vi.mocked(sendSmtp).mockRejectedValue(new MailError("The SMTP server didn't answer on that port."));
    await expect(deliver({ kind: "imap", address: "jane@example.com" }, mail)).rejects.toThrow("didn't answer");
    expect(recordMailCheck).toHaveBeenCalledWith({ problem: "The SMTP server didn't answer on that port." });
  });
});
