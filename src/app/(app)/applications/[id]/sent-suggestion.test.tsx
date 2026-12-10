import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { toastWithUndo } from "@/components/change-status";
import { toast } from "@/components/toast";
import { answerSentSuggestion } from "@/lib/status-actions";

import { SentSuggestion } from "./sent-suggestion";

vi.mock("@/components/change-status", () => ({ changeStatus: vi.fn(), toastWithUndo: vi.fn() }));
vi.mock("@/components/toast", () => ({ toast: vi.fn() }));
vi.mock("@/lib/status-actions", () => ({ answerSentSuggestion: vi.fn(async () => ({ ok: true, data: { eventId: "ev-1" }, toast: "Marked as sent. Fingers crossed!" })) }));
vi.mock("./actions", () => ({ setInterviewDate: vi.fn() }));

beforeEach(() => {
  vi.mocked(answerSentSuggestion).mockClear();
  vi.mocked(toastWithUndo).mockClear();
  vi.mocked(toast).mockClear();
});

describe("“an app says you sent this” (hunt)", () => {
  it("says nothing has changed, and records the user's yes with how it went out", async () => {
    const user = userEvent.setup();
    render(<SentSuggestion id="app-1" status="SENT" />);
    const notice = screen.getByRole("region", { name: "Did you send this application?" });
    expect(notice).toHaveTextContent("An app connected to hunt (such as Claude) says you sent this application.");
    expect(notice).toHaveTextContent("Nothing has changed yet: only you can say it was sent.");

    await user.click(screen.getByRole("button", { name: "Yes, I sent it" }));
    await user.click(screen.getByRole("menuitem", { name: "By email" }));
    expect(answerSentSuggestion).toHaveBeenCalledWith({ id: "app-1", accept: true, sentVia: "EMAIL" });
    expect(toastWithUndo).toHaveBeenCalledWith("Marked as sent. Fingers crossed!", "ev-1");
  });

  it("names a later status when that's what the app said, and drops it on a no", async () => {
    vi.mocked(answerSentSuggestion).mockResolvedValueOnce({ ok: true, data: { eventId: null }, toast: "Left as it was." });
    const user = userEvent.setup();
    render(<SentSuggestion id="app-1" status="INTERVIEW" />);
    expect(screen.getByRole("region")).toHaveTextContent("says this application is now at Interview.");
    expect(screen.getByRole("button", { name: "Yes, move it to Interview" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "No, I didn’t" }));
    expect(answerSentSuggestion).toHaveBeenCalledWith({ id: "app-1", accept: false });
    expect(toastWithUndo).toHaveBeenCalledWith("Left as it was.", null);
  });

  it("says why when it couldn't be recorded", async () => {
    vi.mocked(answerSentSuggestion).mockResolvedValueOnce({ ok: false, error: "That application no longer exists." });
    const user = userEvent.setup();
    render(<SentSuggestion id="app-1" status="SENT" />);
    await user.click(screen.getByRole("button", { name: "Yes, I sent it" }));
    await user.click(screen.getByRole("menuitem", { name: "Just mark it as sent" }));
    expect(answerSentSuggestion).toHaveBeenCalledWith({ id: "app-1", accept: true });
    expect(toast).toHaveBeenCalledWith("That application no longer exists.");
    expect(toastWithUndo).not.toHaveBeenCalled();
  });
});
