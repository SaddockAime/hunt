import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { changePassword, confirmTwoStep, newRecoveryCodes, startTwoStep, stopTwoStep } from "./sign-in-actions";
import { SignInSection } from "./sign-in-section";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
vi.mock("@/components/toast", () => ({ toast: vi.fn(), toastResult: (result: unknown) => result }));
vi.mock("./sign-in-actions", () => ({
  startTwoStep: vi.fn(async () => ({ ok: true, data: { key: "JBSWY3DPEHPK3PXP", url: "otpauth://totp/hunt%3Ajobs.example?secret=JBSWY3DPEHPK3PXP&issuer=hunt" } })),
  confirmTwoStep: vi.fn(),
  newRecoveryCodes: vi.fn(),
  stopTwoStep: vi.fn(async () => ({ ok: true, data: null })),
  changePassword: vi.fn(),
}));

const CODES = ["aaaa-bbbb", "cccc-dddd"];

beforeEach(() => vi.clearAllMocks());

const email = "jane@example.org";

describe("SignInSection (hunt)", () => {
  it("sets up two-step sign-in with a QR code, a link and the key, then shows the recovery codes once", async () => {
    vi.mocked(confirmTwoStep).mockResolvedValueOnce({ ok: false, error: "That code didn't work." }).mockResolvedValueOnce({ ok: true, data: { codes: CODES } });
    render(<SignInSection email={email} view={{ on: false }} />);
    expect(screen.getByRole("status")).toHaveTextContent("Two-step sign-in is off");
    await userEvent.click(screen.getByRole("button", { name: "Set up two-step sign-in" }));

    const steps = screen.getByRole("list", { name: "Set up two-step sign-in" });
    expect(within(steps).getByRole("img", { name: "QR code for your authenticator app" })).toBeInTheDocument();
    expect(within(steps).getByRole("link", { name: "Open it in your authenticator app" })).toHaveAttribute("href", expect.stringMatching(/^otpauth:\/\/totp\//));
    expect(within(steps).getByLabelText("Setup key")).toHaveTextContent("JBSW Y3DP EHPK 3PXP");

    const turnOn = within(steps).getByRole("button", { name: "Turn on" });
    expect(turnOn).toBeDisabled();
    await userEvent.type(within(steps).getByLabelText("Type the 6-digit code it shows"), "123456");
    // The password too: a code alone, at an unlocked screen, doesn't turn it on.
    expect(turnOn).toBeDisabled();
    await userEvent.type(within(steps).getByLabelText("Your hunt password"), "correct horse");
    await userEvent.click(turnOn);
    expect(await screen.findByText("That code didn't work.")).toBeInTheDocument();
    await userEvent.click(turnOn);
    expect(confirmTwoStep).toHaveBeenLastCalledWith({ key: "JBSWY3DPEHPK3PXP", code: "123456", password: "correct horse" });

    const codes = await screen.findByRole("list", { name: "Recovery codes" });
    expect(within(codes).getAllByRole("listitem").map((item) => item.textContent)).toEqual(CODES);
    await userEvent.click(screen.getByRole("button", { name: "I've saved them" }));
    expect(refresh).toHaveBeenCalled();
    expect(screen.queryByRole("list", { name: "Recovery codes" })).not.toBeInTheDocument();
  });

  it("asks for the password before new recovery codes or turning it off", async () => {
    vi.mocked(newRecoveryCodes).mockResolvedValue({ ok: true, data: { codes: CODES } });
    render(<SignInSection email={email} view={{ on: true, since: "2026-12-01T10:00:00.000Z", recoveryLeft: 2 }} />);
    expect(screen.getByRole("status")).toHaveTextContent("Two-step sign-in is on");
    expect(screen.getByText(/2 recovery codes left\. Make new ones/)).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Turn off two-step sign-in" }));
    await userEvent.type(screen.getByLabelText("Your password, to turn it off"), "correct horse");
    await userEvent.click(screen.getByRole("button", { name: "Turn off" }));
    expect(stopTwoStep).toHaveBeenCalledWith({ password: "correct horse" });
    expect(refresh).toHaveBeenCalled();

    await userEvent.click(screen.getByRole("button", { name: "Make new recovery codes" }));
    await userEvent.type(screen.getByLabelText("Your password, to make new codes"), "correct horse");
    await userEvent.click(screen.getByRole("button", { name: "Make new codes" }));
    expect(await screen.findByRole("list", { name: "Recovery codes" })).toBeInTheDocument();
  });

  it("says whose sign-in it is, and changes the password once all three are typed", async () => {
    vi.mocked(changePassword).mockResolvedValueOnce({ ok: false, error: "The two new passwords don't match." }).mockResolvedValueOnce({ ok: true, data: null });
    render(<SignInSection email={email} view={{ on: false }} />);
    expect(screen.getByText(/You sign in as jane@example\.org with your password/)).toBeInTheDocument();
    const change = screen.getByRole("button", { name: "Change password" });
    await userEvent.type(screen.getByLabelText("Your password now"), "correct horse");
    await userEvent.type(screen.getByLabelText("New password"), "battery staple");
    expect(change).toBeDisabled();
    await userEvent.type(screen.getByLabelText("The new password again"), "battery stapl");
    await userEvent.click(change);
    expect(await screen.findByRole("alert")).toHaveTextContent("The two new passwords don't match.");

    await userEvent.type(screen.getByLabelText("The new password again"), "e");
    await waitFor(() => expect(change).toBeEnabled());
    await userEvent.click(change);
    expect(changePassword).toHaveBeenLastCalledWith({ current: "correct horse", password: "battery staple", confirm: "battery staple" });
    await waitFor(() => expect(screen.getByLabelText("Your password now")).toHaveValue(""));
  });

  it("starts nothing until asked", () => {
    render(<SignInSection email={email} view={{ on: false }} />);
    expect(startTwoStep).not.toHaveBeenCalled();
  });
});
