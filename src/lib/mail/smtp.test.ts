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

const server = vi.hoisted(() => ({ answer: undefined as { host: string; servername?: string } | undefined }));
vi.mock("./host-guard", () => ({ mailServer: async (host: string) => server.answer ?? { host } }));

import { sendSmtp, smtpProblem, testSmtp } from "./smtp";

// hunt: sending through the user's own SMTP server, with nodemailer mocked.

const settings = { smtpHost: "smtp.example.com", smtpPort: 465, username: "jane@example.com", password: "app-password" };

beforeEach(() => {
  smtp.sendMail.mockReset().mockResolvedValue({});
  smtp.verify.mockReset().mockResolvedValue(true);
  smtp.close.mockReset();
  server.answer = undefined;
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

  it("connects to the address that was checked, keeping the name for the certificate", async () => {
    server.answer = { host: "203.0.113.7", servername: "smtp.example.com" };
    await testSmtp(settings);
    expect(smtp.options).toMatchObject({ host: "203.0.113.7", tls: { servername: "smtp.example.com" } });
  });

  it("keeps the server's own words out of the message", async () => {
    smtp.verify.mockRejectedValue(Object.assign(new Error("554 5.7.1 <internal-relay-7> says no"), { response: "554 5.7.1 <internal-relay-7> says no" }));
    const error = (await testSmtp(settings).catch((caught: unknown) => caught)) as { message: string; detail?: string };
    expect(error).toMatchObject({ message: expect.stringContaining("Sending didn't work."), detail: "554 5.7.1 <internal-relay-7> says no" });
    expect(error.message).not.toContain("internal-relay");
  });

  it("says what went wrong in words", async () => {
    smtp.verify.mockRejectedValue(Object.assign(new Error("535 auth"), { code: "EAUTH" }));
    await expect(testSmtp(settings)).rejects.toThrow("refused the user name or password for sending");
    smtp.sendMail.mockRejectedValue(Object.assign(new Error("dns"), { code: "EDNS" }));
    await expect(sendSmtp(settings, { from: "jane@example.com", to: "a@b.example", subject: "s", body: "b" })).rejects.toThrow("That SMTP server wasn't found.");
  });
});

describe("smtpProblem", () => {
  const words = (error: object, sending = false) => smtpProblem(Object.assign(new Error("x"), error), sending);

  it("names a certificate problem, apart from a server that doesn't answer", () => {
    expect(words({ code: "ESOCKET", message: "wrong version number" }).message).toContain("465 is secure from the start");
    expect(words({ code: "ESOCKET", message: "self-signed certificate" }).message).toContain("certificate or settings");
    expect(words({ code: "ECONNECTION", message: "connect ECONNREFUSED", command: "CONN" })).toMatchObject({ message: expect.stringContaining("didn't answer on that port"), flags: { transient: true } });
  });

  it("can't tell whether a message went out when the connection dropped after it was made, so it says to check Sent", () => {
    const dropped = words({ code: "ESOCKET", command: "DATA", message: "Connection closed" }, true);
    expect(dropped).toMatchObject({ message: expect.stringContaining("Check your Sent folder"), flags: { maybeSent: true } });
    // Still connecting: nothing could have gone out.
    expect(words({ code: "ETIMEDOUT", command: "CONN" }, true).flags.maybeSent).toBeFalsy();
    // A test doesn't send anything.
    expect(words({ code: "ESOCKET", command: "DATA" }, false).flags.maybeSent).toBeFalsy();
  });

  it("tells too big, busy and refused apart by the server's code", () => {
    expect(words({ responseCode: 552 }).message).toContain("too big");
    expect(words({ responseCode: 451 })).toMatchObject({ message: expect.stringContaining("busy or limiting"), flags: { transient: true } });
    expect(words({ responseCode: 550 }).message).toContain("address may not exist");
    expect(words({ responseCode: 535 }).message).toContain("user name or password");
  });
});
