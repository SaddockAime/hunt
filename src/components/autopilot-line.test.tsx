import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { letAutopilotSend, retryAutopilotSend, showAutopilotForm, stopAutopilotSend } from "@/lib/autopilot/actions";
import { EMPTY_REPORT } from "@/lib/autopilot/report";

import { AutopilotLine } from "./autopilot-line";

const refresh = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
vi.mock("@/lib/autopilot/actions", () => ({
  letAutopilotSend: vi.fn(async () => ({ ok: true, data: null })),
  retryAutopilotSend: vi.fn(async () => ({ ok: true, data: null })),
  sendAutopilotNow: vi.fn(async () => ({ ok: true, data: null })),
  showAutopilotForm: vi.fn(async () => ({ ok: true, data: null })),
  stopAutopilotSend: vi.fn(async () => ({ ok: true, data: null })),
}));
vi.mock("@/components/toast", () => ({ toast: vi.fn(), toastResult: (result: unknown) => result }));

beforeEach(() => vi.clearAllMocks());

describe("AutopilotLine (hunt)", () => {
  it("offers Stop while a send waits, named for its application", async () => {
    const user = userEvent.setup();
    render(<AutopilotLine applicationId="a" state={{ state: "queued", sendAt: "2026-12-23T14:32:00Z" }} about="Ledgerly, Designer" />);
    expect(screen.getByText(/Autopilot sends it at/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Stop: Ledgerly, Designer" }));
    expect(stopAutopilotSend).toHaveBeenCalledWith({ id: "a" });
    expect(refresh).toHaveBeenCalled();
  });

  it("asks for the user's yes on a draft that could go", async () => {
    const user = userEvent.setup();
    render(<AutopilotLine applicationId="a" state={{ state: "skipped", why: "Autopilot sends only what you approve.", ask: true }} />);
    await user.click(screen.getByRole("button", { name: "Let autopilot send it" }));
    expect(letAutopilotSend).toHaveBeenCalledWith({ id: "a" });
  });

  it("says why it left one to the user, with what it filled in and how to finish", async () => {
    const user = userEvent.setup();
    render(<AutopilotLine applicationId="a" state={{ state: "needs-you", reason: "One question needs you: Why us?.", report: { ...EMPTY_REPORT, filled: ["Full name", "Email"], kept: true } }} />);
    expect(screen.getByText(/Needs you: One question needs you/)).toBeInTheDocument();
    expect(screen.getByText("Filled in: Full name, Email.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Finish it yourself" }));
    expect(showAutopilotForm).toHaveBeenCalledWith({ id: "a" });
    await user.click(screen.getByRole("button", { name: "Let autopilot try again" }));
    expect(retryAutopilotSend).toHaveBeenCalledWith({ id: "a" });
  });

  it("never offers to try again what may have gone", () => {
    render(<AutopilotLine applicationId="a" state={{ state: "needs-you", reason: "It may have gone.", report: { ...EMPTY_REPORT, maybeSent: true } }} />);
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("leaves a skipped draft with its reason and nothing to press", () => {
    render(<AutopilotLine applicationId="a" state={{ state: "skipped", why: "It looks like a scam.", ask: false }} />);
    expect(screen.getByText("Autopilot leaves it to you: It looks like a scam.")).toBeInTheDocument();
    expect(screen.queryByRole("button")).toBeNull();
  });
});
