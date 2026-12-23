import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { saveGoogleSettings } from "@/lib/google/actions";
import { disconnectMailbox, saveMailbox, saveMicrosoftClient, testMailbox } from "@/lib/mail/actions";

import { MailboxSection, type MailboxView } from "./mailbox-section";

vi.mock("@/lib/mail/actions", () => ({
  saveMailbox: vi.fn(async () => ({ ok: true, data: null })),
  testMailbox: vi.fn(async () => ({ ok: true, data: null })),
  checkMailbox: vi.fn(async () => ({ ok: true, data: null })),
  disconnectMailbox: vi.fn(async () => ({ ok: true, data: null })),
  saveMicrosoftClient: vi.fn(async () => ({ ok: true, data: null })),
}));
vi.mock("@/lib/google/actions", () => ({ saveGoogleSettings: vi.fn(async () => ({ ok: true, data: null })) }));
const router = vi.hoisted(() => ({ refresh: vi.fn(), replace: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("@/components/toast", () => ({ toast: vi.fn(), toastResult: (result: unknown) => result }));
vi.mock("@/components/save-tracker", () => ({ useTrackSave: () => (promise: Promise<unknown>) => promise }));

const redirect = "http://localhost:3000/api/microsoft/callback";
const none = { id: "", secretState: "none" } as const;
const connected: MailboxView = {
  kind: "imap",
  email: "jane@example.com",
  imapHost: "imap.mail.me.com",
  imapPort: 993,
  smtpHost: "smtp.mail.me.com",
  smtpPort: 587,
  username: "jane@icloud.com",
  lastSync: "today at 09:56",
  syncProblem: null,
};

const reading = { gmailRead: true, gmailScope: "known", gmailInterval: 10 } as const;

beforeEach(() => vi.clearAllMocks());

describe("MailboxSection (hunt)", () => {
  it("fills in a provider's servers and connects with the app password", async () => {
    const user = userEvent.setup();
    render(<MailboxSection mailbox={null} microsoft={none} redirectUri={redirect} gmailSends={false} outcome={null} reading={reading} />);
    const form = screen.getByRole("form", { name: "Connect a mailbox" });
    expect(within(form).getByRole("link", { name: /Make an app password/ })).toHaveAttribute("href", "https://myaccount.google.com/apppasswords");
    await user.selectOptions(within(form).getByLabelText("Provider"), "icloud");
    // A known provider's servers are filled in and folded away, with its app password steps shown.
    expect(within(form).getByRole("list", { name: "Making an app password for iCloud Mail" })).toHaveTextContent("App-Specific Passwords");
    expect(within(form).queryByLabelText("IMAP server (reading)")).not.toBeInTheDocument();
    await user.click(within(form).getByRole("button", { name: "Change them" }));
    expect(within(form).getByLabelText("IMAP server (reading)")).toHaveValue("imap.mail.me.com");
    expect(within(form).getByLabelText("SMTP port")).toHaveValue("587");
    await user.type(within(form).getByLabelText("Email address"), "jane@icloud.com");
    await user.type(within(form).getByLabelText("App password"), "abcd-efgh");
    await user.click(within(form).getByRole("button", { name: "Connect" }));
    expect(saveMailbox).toHaveBeenCalledWith({
      email: "jane@icloud.com",
      username: "jane@icloud.com",
      password: "abcd-efgh",
      imapHost: "imap.mail.me.com",
      imapPort: 993,
      smtpHost: "smtp.mail.me.com",
      smtpPort: 587,
    });
  });

  it("guides through Microsoft's app registration, and offers the sign-in once both parts are saved", async () => {
    const user = userEvent.setup();
    const { rerender } = render(<MailboxSection mailbox={null} microsoft={none} redirectUri={redirect} gmailSends={false} outcome={null} reading={reading} />);
    await user.click(screen.getByRole("radio", { name: "Outlook or Microsoft 365" }));
    const steps = screen.getByRole("list", { name: "Set up Microsoft" });
    expect(within(steps).getByText(redirect)).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Connect with Microsoft" })).not.toBeInTheDocument();
    await user.type(screen.getByLabelText("Application (client) ID"), "app-id");
    await user.tab();
    expect(saveMicrosoftClient).toHaveBeenCalledWith({ id: "app-id" });
    rerender(<MailboxSection mailbox={null} microsoft={{ id: "app-id", secretState: "set" }} redirectUri={redirect} gmailSends={false} outcome={null} reading={reading} />);
    expect(screen.getByRole("link", { name: "Connect with Microsoft" })).toHaveAttribute("href", "/api/microsoft/connect");
  });

  it("shows the connected mailbox, tests it and disconnects after asking", async () => {
    const user = userEvent.setup();
    render(<MailboxSection mailbox={connected} microsoft={none} redirectUri={redirect} gmailSends outcome={null} reading={reading} />);
    expect(screen.getByRole("status")).toHaveTextContent("Connected as jane@example.com through imap.mail.me.com");
    expect(screen.getByText("Last checked today at 09:56")).toBeInTheDocument();
    expect(screen.getByText(/so hunt sends from Gmail/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Test connection" }));
    expect(testMailbox).toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Disconnect" }));
    await user.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Disconnect" }));
    expect(disconnectMailbox).toHaveBeenCalled();
  });

  it("shows a failed check, and keeps the saved password when settings change", async () => {
    const user = userEvent.setup();
    render(<MailboxSection mailbox={{ ...connected, syncProblem: "The mail server refused the user name or password." }} microsoft={none} redirectUri={redirect} gmailSends={false} outcome={null} reading={reading} />);
    expect(screen.getByRole("alert")).toHaveTextContent("refused the user name or password");
    await user.click(screen.getByRole("button", { name: "Change settings" }));
    const form = screen.getByRole("form", { name: "Connect a mailbox" });
    expect(within(form).getByLabelText("Provider")).toHaveValue("icloud");
    expect(within(form).getByLabelText(/App password/)).not.toBeRequired();
    await user.click(within(form).getByRole("button", { name: "Connect" }));
    expect(saveMailbox).toHaveBeenCalledWith(expect.objectContaining({ password: "", username: "jane@icloud.com" }));
  });

  it("has the inbox check's settings beside a connected mailbox, without Google", async () => {
    const user = userEvent.setup();
    const { rerender } = render(<MailboxSection mailbox={connected} microsoft={none} redirectUri={redirect} gmailSends={false} outcome={null} reading={reading} />);
    await user.click(screen.getByRole("radio", { name: "Every new email" }));
    expect(saveGoogleSettings).toHaveBeenCalledWith({ gmailScope: "all" });
    await user.selectOptions(screen.getByLabelText("Check every"), "30");
    expect(saveGoogleSettings).toHaveBeenCalledWith({ gmailInterval: 30 });
    await user.click(screen.getByRole("switch", { name: "Read replies" }));
    expect(saveGoogleSettings).toHaveBeenCalledWith({ gmailRead: false });
    expect(screen.queryByLabelText("Check every")).not.toBeInTheDocument();

    rerender(<MailboxSection mailbox={connected} microsoft={none} redirectUri={redirect} gmailSends={false} outcome={null} reading={{ ...reading, gmailRead: false }} />);
    expect(screen.getByText("Read replies is off, so hunt only sends from this mailbox.")).toBeInTheDocument();
    // Nothing to set before a mailbox is connected.
    rerender(<MailboxSection mailbox={null} microsoft={none} redirectUri={redirect} gmailSends={false} outcome={null} reading={reading} />);
    expect(screen.queryByRole("switch", { name: "Read replies" })).not.toBeInTheDocument();
  });
});
