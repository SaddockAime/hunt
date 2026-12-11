import { beforeEach, describe, expect, it, vi } from "vitest";

const smtp = vi.hoisted(() => ({ options: undefined as unknown, sendMail: vi.fn(), verify: vi.fn(), close: vi.fn() }));
vi.mock("nodemailer", () => ({
  default: {
    createTransport: (options: unknown) => {
      smtp.options = options;
      return { sendMail: smtp.sendMail, verify: smtp.verify, close: smtp.close };
    },
  },
}));

import { sendSmtp, testSmtp } from "./smtp";

// hunt: sending through the user's own SMTP server, with nodemailer mocked.

const settings = { smtpHost: "smtp.example.com", smtpPort: 465, username: "jane@example.com", password: "app-password" };

beforeEach(() => {
  smtp.sendMail.mockReset().mockResolvedValue({});
  smtp.verify.mockReset().mockResolvedValue(true);
  smtp.close.mockReset();
});

describe("sendSmtp", () => {
  it("sends the same MIME message Gmail gets, to each address on the To line", async () => {
    await sendSmtp(settings, { from: "Jane Doe <jane@example.com>", to: "careers@northwind.example, Anna <anna@northwind.example>", subject: "Application", body: "Dear team,", messageId: "<hunt-1@example.com>" });
    const sent = smtp.sendMail.mock.calls[0][0] as { envelope: unknown; raw: string };
    expect(sent.envelope).toEqual({ from: "jane@example.com", to: ["careers@northwind.example", "anna@northwind.example"] });
    expect(sent.raw).toContain("Message-ID: <hunt-1@example.com>");
    expect(sent.raw).toContain("Subject: Application");
    expect(smtp.close).toHaveBeenCalled();
  });

  it("uses TLS from the start on 465, and requires STARTTLS on any other port", async () => {
    await testSmtp(settings);
    expect(smtp.options).toMatchObject({ host: "smtp.example.com", port: 465, secure: true, requireTLS: false });
    await testSmtp({ ...settings, smtpPort: 587 });
    expect(smtp.options).toMatchObject({ port: 587, secure: false, requireTLS: true });
  });

  it("says what went wrong in words", async () => {
    smtp.verify.mockRejectedValue(Object.assign(new Error("535 auth"), { code: "EAUTH" }));
    await expect(testSmtp(settings)).rejects.toThrow("refused the user name or password for sending");
    smtp.sendMail.mockRejectedValue(Object.assign(new Error("dns"), { code: "EDNS" }));
    await expect(sendSmtp(settings, { from: "jane@example.com", to: "a@b.example", subject: "s", body: "b" })).rejects.toThrow("That SMTP server wasn't found.");
  });
});
