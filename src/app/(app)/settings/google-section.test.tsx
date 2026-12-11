import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { checkInbox, disconnectGoogleAccount, saveGoogleSettings } from "@/lib/google/actions";

import { GoogleSection, type GoogleClientView, type GoogleSettings } from "./google-section";

vi.mock("@/lib/google/actions", () => ({
  saveGoogleClient: vi.fn(async () => ({ ok: true, data: { id: "", idState: "none", secretState: "none" } })),
  checkInbox: vi.fn(async () => ({ ok: true, data: null })),
  disconnectGoogleAccount: vi.fn(async () => ({ ok: true, data: null })),
  saveGoogleSettings: vi.fn(async () => ({ ok: true, data: null })),
  testConnection: vi.fn(async () => ({
    ok: true,
    data: [
      { group: "send", ok: true, text: "Sending from your address: works." },
      { group: "read", ok: true, text: "Reading your mail: works." },
      { group: "calendar", ok: false, text: "Your calendar: not allowed. Connect again and tick it on Google's page to use it." },
    ],
  })),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/components/toast", () => ({ toast: vi.fn(), toastResult: (result: unknown) => result }));

const settings: GoogleSettings = {
  gmailRead: true,
  gmailScope: "known",
  gmailInterval: 10,
  calendarAvailability: true,
  calendarEvents: true,
  calendarId: "primary",
  workDays: [1, 2, 3, 4, 5],
  workStart: "09:00",
  workEnd: "17:00",
  workTimeZone: null,
  slotMinutes: 45,
  bufferMinutes: 15,
};
const redirect = "http://localhost:3000/api/google/callback";
const client: GoogleClientView = { id: "", idState: "none", secretState: "none" };

beforeEach(() => vi.mocked(saveGoogleSettings).mockClear());

describe("GoogleSection (E15-1)", () => {
  it("explains the setup while the server has no Google client", () => {
    render(<GoogleSection client={client} connection={{ status: "not-configured" }} initial={settings} browserTimeZone="Europe/Berlin" redirectUri={redirect} />);
    expect(screen.getByText(redirect)).toBeInTheDocument();
    expect(screen.getByLabelText("Client ID")).toBeInTheDocument();
    expect(screen.getByLabelText("Client secret")).toHaveAttribute("type", "password");
  });

  it("guides the setup step by step, each step linked to its page in Google Cloud Console (hunt)", () => {
    render(<GoogleSection client={client} connection={{ status: "not-configured" }} initial={settings} browserTimeZone={null} redirectUri={redirect} />);
    const steps = within(screen.getByRole("list", { name: "Set up Google" })).getAllByRole("listitem");
    expect(steps).toHaveLength(6);
    expect(within(steps[0]).getByRole("link", { name: /Create a project/ })).toHaveAttribute("href", "https://console.cloud.google.com/projectcreate");
    expect(within(steps[3]).getByRole("link", { name: /Audience/ })).toHaveAttribute("target", "_blank");
    expect(steps[3]).toHaveTextContent("Left in Testing, Google stops hunt's access every 7 days.");
    // localhost is fine for Google, so there's no warning; the address can be fixed with DOSSIER_PUBLIC_URL.
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(steps[4]).toHaveTextContent("set DOSSIER_PUBLIC_URL");
  });

  it("warns before Google refuses the redirect address (hunt)", () => {
    render(
      <GoogleSection client={client} connection={{ status: "not-configured" }} initial={settings} browserTimeZone={null} redirectUri="http://192.168.1.20:3000/api/google/callback" publicUrlSet />,
    );
    expect(screen.getByRole("alert")).toHaveTextContent("Google doesn't accept an IP address here");
    expect(screen.getByRole("list", { name: "Set up Google" })).not.toHaveTextContent("set DOSSIER_PUBLIC_URL to the one to use");
  });

  it("tests each permission once connected, sending nothing (hunt)", async () => {
    render(
      <GoogleSection
        client={client}
        connection={{ status: "connected", email: "jane@gmail.com", canSend: true, canRead: true, canUseCalendar: false, lastSync: null, syncProblem: null, signInProblem: null }}
        initial={settings}
        browserTimeZone={null}
        redirectUri={redirect}
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: "Test connection" }));
    const results = within(await screen.findByRole("list", { name: "Connection test" })).getAllByRole("listitem");
    expect(results.map((item) => item.textContent)).toEqual([
      "✓ Sending from your address: works.",
      "✓ Reading your mail: works.",
      "✗ Your calendar: not allowed. Connect again and tick it on Google's page to use it.",
    ]);
  });

  it("offers to connect", () => {
    render(<GoogleSection client={client} connection={{ status: "disconnected" }} initial={settings} browserTimeZone={null} redirectUri={redirect} />);
    expect(screen.getByRole("link", { name: "Connect Google account" })).toHaveAttribute("href", "/api/google/connect");
  });

  it("asks to connect again once Google refuses the saved access (#136)", () => {
    const problem = "Google no longer accepts hunt's access. Connect your Google account again.";
    render(
      <GoogleSection
        client={client}
        connection={{ status: "connected", email: "jane@gmail.com", canSend: true, canRead: true, canUseCalendar: true, lastSync: null, syncProblem: problem, signInProblem: problem }}
        initial={settings}
        browserTimeZone={null}
        redirectUri={redirect}
      />,
    );
    expect(screen.getByRole("alert")).toHaveTextContent("Until then, hunt doesn't check your mail or calendar.");
    expect(screen.getByRole("link", { name: "Connect again" })).toHaveAttribute("href", "/api/google/connect");
  });

  it("saves each choice, links to missing permissions, and disconnects after asking", async () => {
    const user = userEvent.setup();
    render(
      <GoogleSection
        client={client}
        connection={{ status: "connected", email: "jane@gmail.com", canSend: true, canRead: true, canUseCalendar: false, lastSync: "today at 10:00", syncProblem: null, signInProblem: null }}
        initial={settings}
        browserTimeZone="Europe/Berlin"
        redirectUri={redirect}
      />,
    );
    expect(screen.getByText("jane@gmail.com")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Allow" })).toHaveAttribute("href", "/api/google/connect?scopes=calendar");
    expect(screen.getByText("Last checked today at 10:00")).toBeInTheDocument();

    await user.click(screen.getByRole("radio", { name: "Every new email" }));
    expect(saveGoogleSettings).toHaveBeenLastCalledWith({ gmailScope: "all" });
    await user.click(screen.getByRole("button", { name: "Sat" }));
    expect(saveGoogleSettings).toHaveBeenLastCalledWith({ workDays: [1, 2, 3, 4, 5, 6] });
    await user.selectOptions(screen.getByRole("combobox", { name: "Interview length" }), "60");
    expect(saveGoogleSettings).toHaveBeenLastCalledWith({ slotMinutes: 60 });
    await user.type(screen.getByRole("textbox", { name: "Time zone" }), "America/New_York");
    await user.tab();
    expect(saveGoogleSettings).toHaveBeenLastCalledWith({ workTimeZone: "America/New_York" });

    await user.click(screen.getByRole("button", { name: "Check now" }));
    expect(checkInbox).toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Disconnect" }));
    await user.click(screen.getByRole("button", { name: "Disconnect" }));
    expect(disconnectGoogleAccount).toHaveBeenCalled();
  });
});
