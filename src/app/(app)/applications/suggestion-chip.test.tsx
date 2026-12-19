import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { changeStatus, toastWithUndo } from "@/components/change-status";
import { toast } from "@/components/toast";
import { applySuggestedStatus } from "@/lib/google/actions";

import { SuggestionChip } from "./suggestion-chip";

const router = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("@/components/change-status", () => ({ changeStatus: vi.fn(async () => true), toastWithUndo: vi.fn() }));
vi.mock("@/components/toast", () => ({ toast: vi.fn() }));
vi.mock("@/lib/google/actions", () => ({ applySuggestedStatus: vi.fn(async () => ({ ok: true, data: { eventId: "event-1" }, toast: "An interview! You've got this." })) }));

const base = { id: "app-1", role: "Designer", company: "Ledgerly" };

beforeEach(() => {
  vi.mocked(applySuggestedStatus).mockClear();
  vi.mocked(changeStatus).mockClear();
  vi.mocked(toastWithUndo).mockClear();
  vi.mocked(toast).mockClear();
  router.refresh.mockClear();
});

describe("what hunt offers on a card (hunt)", () => {
  it("shows nothing when there's nothing to offer", () => {
    const { container } = render(<SuggestionChip row={{ ...base, suggestion: null }} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("moves it where the mail points on one click, with Undo", async () => {
    const user = userEvent.setup();
    render(<SuggestionChip row={{ ...base, suggestion: { kind: "mail", status: "INTERVIEW", emailId: "mail-1" } }} />);
    expect(screen.getByText("Their mail suggests Interview.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Move to Interview for Designer, Ledgerly" }));
    expect(applySuggestedStatus).toHaveBeenCalledWith({ emailId: "mail-1", accept: true });
    expect(toastWithUndo).toHaveBeenCalledWith("An interview! You've got this.", "event-1");
    expect(router.refresh).toHaveBeenCalled();
  });

  it("leaves it as it was on Not now", async () => {
    const user = userEvent.setup();
    render(<SuggestionChip row={{ ...base, suggestion: { kind: "mail", status: "REJECTED", emailId: "mail-2" } }} />);
    await user.click(screen.getByRole("button", { name: "Not now for Designer, Ledgerly" }));
    expect(applySuggestedStatus).toHaveBeenCalledWith({ emailId: "mail-2", accept: false });
  });

  it("says why when the move fails", async () => {
    vi.mocked(applySuggestedStatus).mockResolvedValueOnce({ ok: false, error: "That email is no longer in hunt." } as never);
    const user = userEvent.setup();
    render(<SuggestionChip row={{ ...base, suggestion: { kind: "mail", status: "SCREENING", emailId: "mail-3" } }} />);
    await user.click(screen.getByRole("button", { name: /Move to Screening/ }));
    expect(toast).toHaveBeenCalledWith("That email is no longer in hunt.");
    expect(router.refresh).not.toHaveBeenCalled();
  });

  it("offers to close it after a long silence, as Rejected with Undo through the status change", async () => {
    const user = userEvent.setup();
    render(<SuggestionChip row={{ ...base, suggestion: { kind: "quiet", days: 34 } }} />);
    expect(screen.getByText("No news for 34 days.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Close as no reply for Designer, Ledgerly" }));
    expect(changeStatus).toHaveBeenCalledWith("app-1", "REJECTED");
    expect(router.refresh).toHaveBeenCalled();
  });
});
