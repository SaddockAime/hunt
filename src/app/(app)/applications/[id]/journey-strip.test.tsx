import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { changeStatus } from "@/components/change-status";
import { toast } from "@/components/toast";
import type { Journey } from "@/lib/journey";
import { logFollowUp, logReply, readPastedReply } from "@/lib/journey-actions";

import { JourneyStrip } from "./journey-strip";

vi.mock("@/components/change-status", () => ({ changeStatus: vi.fn(async () => true) }));
vi.mock("@/components/toast", () => ({ toast: vi.fn(), toastResult: (result: unknown) => result }));
vi.mock("@/lib/journey-actions", () => ({
  logReply: vi.fn(async () => ({ ok: true, data: { suggest: "INTERVIEW" }, toast: "Reply logged." })),
  logFollowUp: vi.fn(async () => ({ ok: true, data: null })),
  readPastedReply: vi.fn(async () => ({ ok: true, data: { kind: "REJECTION", summary: "They won't go ahead." } })),
}));

const journey: Journey = {
  steps: [
    { key: "DRAFT", label: "Draft", reached: true, current: false, date: "1 Oct" },
    { key: "SENT", label: "Sent", reached: true, current: false, date: "3 Oct" },
    { key: "SCREENING", label: "Screening", reached: true, current: true, date: null },
    { key: "INTERVIEW", label: "Interview", reached: false, current: false, date: null },
    { key: "OFFER", label: "Offer", reached: false, current: false, date: null },
  ],
  ended: null,
};
const props = { id: "app-1", journey, sent: true, open: true, aiReady: false };

beforeEach(() => {
  vi.mocked(logReply).mockClear();
  vi.mocked(logFollowUp).mockClear();
  vi.mocked(readPastedReply).mockClear();
  vi.mocked(changeStatus).mockClear();
  vi.mocked(toast).mockClear();
});

describe("the journey across an application's page (hunt)", () => {
  it("shows each stage with the day it got there, and where it is now", () => {
    render(<JourneyStrip {...props} />);
    const steps = within(screen.getByRole("region", { name: "Journey" })).getAllByRole("listitem");
    expect(steps.map((step) => step.textContent)).toEqual(["Draft1 Oct", "Sent3 Oct", "Screening (where it is now)", "Interview (not yet)", "Offer (not yet)"]);
    expect(steps[2]).toHaveAttribute("aria-current", "step");
    expect(steps[1]).not.toHaveAttribute("aria-current");
  });

  it("says how it ended", () => {
    render(<JourneyStrip {...props} open={false} journey={{ steps: journey.steps.map((step) => ({ ...step, current: false })), ended: { status: "REJECTED", label: "Rejected", date: "10 Oct" } }} />);
    const steps = within(screen.getByRole("region", { name: "Journey" })).getAllByRole("listitem");
    expect(steps.at(-1)).toHaveTextContent("Rejected10 Oct");
    expect(steps.at(-1)).toHaveAttribute("aria-current", "step");
    // A reply can still be logged; a follow-up no longer makes sense.
    expect(screen.getByRole("button", { name: "They replied" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "I followed up" })).not.toBeInTheDocument();
  });

  it("says whether hunt follows its replies, with where to fix it", () => {
    const { rerender } = render(<JourneyStrip {...props} tracking={{ state: "reading", text: "hunt reads replies from Gmail (jane@gmail.com) and suggests where to move each application. You decide.", fix: null }} />);
    expect(screen.getByText(/hunt reads replies from Gmail/)).toBeInTheDocument();
    rerender(<JourneyStrip {...props} tracking={{ state: "off", text: "hunt can't see replies: no mailbox is connected.", fix: { label: "Connect a mailbox", href: "/settings?section=mailbox" } }} />);
    expect(screen.getByRole("link", { name: "Connect a mailbox" })).toHaveAttribute("href", "/settings?section=mailbox");
    // Nothing to say once it's over.
    rerender(<JourneyStrip {...props} open={false} tracking={{ state: "off", text: "hunt can't see replies: no mailbox is connected.", fix: null }} />);
    expect(screen.queryByText(/can't see replies/)).not.toBeInTheDocument();
  });

  it("has nothing to log on a draft", () => {
    render(<JourneyStrip {...props} sent={false} open={false} />);
    expect(screen.queryByRole("button", { name: "They replied" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "I followed up" })).not.toBeInTheDocument();
  });

  it("notes a follow-up on one click", async () => {
    const user = userEvent.setup();
    render(<JourneyStrip {...props} />);
    await user.click(screen.getByRole("button", { name: "I followed up" }));
    expect(logFollowUp).toHaveBeenCalledWith({ id: "app-1" });
  });
});

describe("“They replied” (hunt)", () => {
  const open = async (aiReady = false) => {
    const user = userEvent.setup();
    render(<JourneyStrip {...props} aiReady={aiReady} />);
    await user.click(screen.getByRole("button", { name: "They replied" }));
    return { user, dialog: screen.getByRole("dialog", { name: "They replied" }) };
  };

  it("logs what it was, when, and its text, then offers the status it leads to", async () => {
    const { user, dialog } = await open();
    expect(within(dialog).getByRole("combobox", { name: "What was it?" })).toHaveValue("ACKNOWLEDGEMENT");
    expect(within(dialog).getAllByRole("option").map((option) => option.textContent)).toEqual(["They got my application", "A question", "An interview invitation", "An offer", "A rejection", "Something else"]);
    // Without an AI model there's nothing to read it with.
    expect(within(dialog).queryByRole("button", { name: "Read it for me" })).not.toBeInTheDocument();

    await user.selectOptions(within(dialog).getByRole("combobox", { name: "What was it?" }), "INTERVIEW");
    await user.type(within(dialog).getByRole("textbox", { name: /What they wrote/ }), "Can you do Thursday?");
    const day = (within(dialog).getByLabelText("When did it come?") as HTMLInputElement).value;
    expect(day).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    await user.click(within(dialog).getByRole("button", { name: "Log reply" }));
    expect(logReply).toHaveBeenCalledWith({ id: "app-1", kind: "INTERVIEW", on: day, text: "Can you do Thursday?", summary: "" });

    // Logged: the status is the user's to change, in one click.
    expect(await within(dialog).findByText(/Move this application to/)).toHaveTextContent("Logged. Move this application to Interview?");
    expect(changeStatus).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole("button", { name: "Move to Interview" }));
    expect(changeStatus).toHaveBeenCalledWith("app-1", "INTERVIEW");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("closes when the reply leads nowhere new, or the user leaves the status", async () => {
    vi.mocked(logReply).mockResolvedValueOnce({ ok: true, data: { suggest: null }, toast: "Reply logged." });
    const first = await open();
    await first.user.click(within(first.dialog).getByRole("button", { name: "Log reply" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    await first.user.click(screen.getByRole("button", { name: "They replied" }));
    await first.user.click(screen.getByRole("button", { name: "Log reply" }));
    await first.user.click(await screen.findByRole("button", { name: "Leave it as it is" }));
    expect(changeStatus).not.toHaveBeenCalled();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("stays open when it couldn't be logged", async () => {
    vi.mocked(logReply).mockResolvedValueOnce({ ok: false, error: "That day hasn't come yet. Choose the day the reply came." });
    const { user, dialog } = await open();
    await user.click(within(dialog).getByRole("button", { name: "Log reply" }));
    expect(screen.getByRole("dialog", { name: "They replied" })).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Log reply" })).toBeInTheDocument();
  });

  it("has the AI read a pasted reply when there's a model, and says what leaves", async () => {
    const { user, dialog } = await open(true);
    expect(within(dialog).getByText(/sends what you pasted to your AI provider/)).toBeInTheDocument();
    // Nothing to read yet.
    await user.click(within(dialog).getByRole("button", { name: "Read it for me" }));
    expect(readPastedReply).not.toHaveBeenCalled();

    const text = "Thank you for applying. We have decided not to go ahead.";
    await user.type(within(dialog).getByRole("textbox", { name: /What they wrote/ }), text);
    await user.click(within(dialog).getByRole("button", { name: "Read it for me" }));
    expect(readPastedReply).toHaveBeenCalledWith({ id: "app-1", text });
    expect(await within(dialog).findByRole("status")).toHaveTextContent("Your AI model reads it as: They won't go ahead.");
    expect(within(dialog).getByRole("combobox", { name: "What was it?" })).toHaveValue("REJECTION");

    await user.click(within(dialog).getByRole("button", { name: "Log reply" }));
    expect(logReply).toHaveBeenCalledWith(expect.objectContaining({ kind: "REJECTION", text, summary: "They won't go ahead." }));
  });

  it("says why when the AI couldn't read it", async () => {
    vi.mocked(readPastedReply).mockResolvedValueOnce({ ok: false, error: "The AI provider didn't answer." });
    const { user, dialog } = await open(true);
    await user.type(within(dialog).getByRole("textbox", { name: /What they wrote/ }), "A reply long enough to be read by the model.");
    await user.click(within(dialog).getByRole("button", { name: "Read it for me" }));
    expect(toast).toHaveBeenCalledWith("The AI provider didn't answer.");
    expect(within(dialog).queryByRole("status")).not.toBeInTheDocument();
  });
});
