import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { changeStatus } from "@/components/change-status";

import { SuggestionChip } from "./suggestion-chip";

const router = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("@/components/change-status", () => ({ changeStatus: vi.fn(async () => true) }));

const base = { id: "app-1", role: "Designer", company: "Ledgerly" };

beforeEach(() => {
  vi.mocked(changeStatus).mockClear();
  router.refresh.mockClear();
});

describe("what hunt offers on a card (hunt)", () => {
  it("shows nothing when there's nothing to offer", () => {
    const { container } = render(<SuggestionChip row={{ ...base, suggestion: null }} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("offers to close it after a long silence, as Rejected with Undo through the status change", async () => {
    const user = userEvent.setup();
    render(<SuggestionChip row={{ ...base, suggestion: { kind: "quiet", days: 34 } }} />);
    expect(screen.getByText("No news for 34 days.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Close as no reply for Designer, Ledgerly" }));
    expect(changeStatus).toHaveBeenCalledWith("app-1", "REJECTED");
    expect(router.refresh).toHaveBeenCalled();
  });

  it("leaves the page as it is when the change didn't happen", async () => {
    vi.mocked(changeStatus).mockResolvedValueOnce(false);
    const user = userEvent.setup();
    render(<SuggestionChip row={{ ...base, suggestion: { kind: "quiet", days: 34 } }} />);
    await user.click(screen.getByRole("button", { name: /^Close as no reply/ }));
    expect(changeStatus).toHaveBeenCalledOnce();
    expect(router.refresh).not.toHaveBeenCalled();
  });
});
