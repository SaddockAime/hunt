import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { EmailStep } from "./email-step";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), replace: vi.fn() }) }));
vi.mock("@/lib/mail/actions", () => ({ saveMailbox: vi.fn(), checkMailbox: vi.fn(), disconnectMailbox: vi.fn(), saveMicrosoftClient: vi.fn(), testMailbox: vi.fn() }));
vi.mock("@/lib/google/actions", () => ({ saveGoogleSettings: vi.fn() }));
vi.mock("@/components/toast", () => ({ toast: vi.fn(), toastResult: (result: unknown) => result }));

describe("the setup guide's Email step (hunt)", () => {
  it("offers the mail app first, needing nothing, then a mailbox with an app password, then Google Cloud", async () => {
    const user = userEvent.setup();
    render(<EmailStep connected={null} google={<p>Google Cloud steps</p>} />);
    const ways = screen.getAllByRole("radio").map((radio) => radio.getAttribute("aria-label"));
    expect(ways).toEqual(["Just my mail app", "Connect my mailbox", "Gmail and Calendar, through Google Cloud"]);

    await user.click(screen.getByRole("radio", { name: "Just my mail app" }));
    expect(screen.getByText("That's all: nothing to set up.")).toBeInTheDocument();

    await user.click(screen.getByRole("radio", { name: "Connect my mailbox" }));
    const form = screen.getByRole("form", { name: "Connect a mailbox" });
    // Gmail's app password, step by step, and its servers filled in out of sight.
    expect(within(form).getByRole("list", { name: "Making an app password for Gmail" })).toHaveTextContent("2-Step Verification");
    expect(within(form).queryByLabelText("IMAP server (reading)")).not.toBeInTheDocument();

    await user.click(screen.getByRole("radio", { name: "Gmail and Calendar, through Google Cloud" }));
    expect(screen.getByText("Google Cloud steps")).toBeInTheDocument();
  });

  it("says where applications already send from", () => {
    render(<EmailStep connected={{ via: "mailbox", email: "jane@example.com" }} google={null} />);
    expect(screen.getByText("jane@example.com")).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "Connect my mailbox" })).toBeChecked();
  });
});
