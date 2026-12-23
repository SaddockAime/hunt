import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { saveAutopilotSettings } from "@/lib/autopilot/actions";
import type { AutopilotSettingsView } from "@/lib/autopilot/data";

import { AutopilotSection } from "./autopilot-section";

vi.mock("@/lib/autopilot/actions", () => ({ saveAutopilotSettings: vi.fn(async () => ({ ok: true, data: null })) }));
vi.mock("@/components/toast", () => ({ toast: vi.fn(), toastResult: (result: unknown) => result }));
vi.mock("@/components/save-tracker", () => ({ useTrackSave: () => (promise: Promise<unknown>) => promise }));

const view: AutopilotSettingsView = {
  on: false,
  accepted: false,
  sites: false,
  privacy: false,
  dailyCap: 5,
  covers: "two-thirds",
  undoMinutes: 10,
  sender: "jane@example.com",
  canFillForms: false,
  siteNames: ["Greenhouse", "Lever", "Ashby", "Workable"],
};

beforeEach(() => vi.clearAllMocks());

describe("Settings → Job agent → Autopilot (hunt)", () => {
  it("can only be turned on after “I understand”", async () => {
    const user = userEvent.setup();
    render(<AutopilotSection initial={view} />);
    const toggle = screen.getByRole("switch", { name: "Let autopilot send my approved applications" });
    expect(toggle).toBeDisabled();
    await user.click(screen.getByRole("checkbox", { name: /I understand/ }));
    expect(saveAutopilotSettings).toHaveBeenCalledWith({ accepted: true });
    expect(toggle).toBeEnabled();
    await user.click(toggle);
    expect(saveAutopilotSettings).toHaveBeenLastCalledWith({ on: true });
    expect(screen.getByText(/^On\. It sends what you approve/)).toBeInTheDocument();
  });

  it("says who emails go out from, and its limits", async () => {
    const user = userEvent.setup();
    render(<AutopilotSection initial={{ ...view, on: true, accepted: true }} />);
    expect(screen.getByText("jane@example.com")).toBeInTheDocument();
    await user.selectOptions(screen.getByRole("combobox", { name: "Send at most" }), "3");
    expect(saveAutopilotSettings).toHaveBeenLastCalledWith({ dailyCap: 3 });
    await user.selectOptions(screen.getByRole("combobox", { name: "Wait before sending" }), "30");
    expect(saveAutopilotSettings).toHaveBeenLastCalledWith({ undoMinutes: 30 });
    expect(screen.queryByRole("option", { name: "Any" })).toBeNull();
  });

  it("fills in job sites' forms only in the desktop app, and says where to connect a mailbox", () => {
    const { rerender } = render(<AutopilotSection initial={{ ...view, sender: null }} />);
    expect(screen.getByRole("switch", { name: "Also fill in and submit forms on job sites" })).toBeDisabled();
    expect(screen.getByText(/Only the desktop app/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "your mailbox" })).toHaveAttribute("href", "/settings?section=mailbox");
    rerender(<AutopilotSection initial={{ ...view, canFillForms: true }} key="desktop" />);
    expect(screen.getByRole("switch", { name: "Also fill in and submit forms on job sites" })).toBeEnabled();
    expect(screen.getByText(/On Greenhouse, Lever, Ashby and Workable/)).toBeInTheDocument();
  });
});
