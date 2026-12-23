import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import type { ScoringView } from "@/lib/scoring/scorers";

import { ScoringStep } from "./scoring-step";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), replace: vi.fn() }) }));
vi.mock("../../(app)/settings/actions", () => ({ saveScorer: vi.fn(async () => ({ ok: true, data: null })), saveScoringKey: vi.fn(), saveOpenRouterScoringModel: vi.fn(), testScoringModel: vi.fn() }));
vi.mock("@/components/toast", () => ({ toast: vi.fn(), toastResult: (result: unknown) => result }));
vi.mock("@/components/save-tracker", () => ({ useTrackSave: () => (promise: Promise<unknown>) => promise }));

describe("the setup guide's Scoring step (hunt)", () => {
  const view = { scorer: "BASIC", keys: { JEV: "none", DECISIONS: "none", OPENROUTER: "none" }, openrouterModel: "" } as unknown as ScoringView;

  it("recommends the basic match without an AI, and folds the scorers with keys of their own away", async () => {
    const user = userEvent.setup();
    render(<ScoringStep initial={view} aiUsable={false} />);
    const radios = screen.getAllByRole("radio");
    expect(radios.map((radio) => radio.getAttribute("aria-label"))).toEqual(["Basic match (no AI)", "Your AI"]);
    expect(screen.getByText(/^Recommended · /)).toBeInTheDocument();
    expect(screen.getByText("Needs an AI")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Other ways to score, with a key of their own" }));
    expect(screen.getAllByRole("radio")).toHaveLength(5);
  });

  it("recommends your AI when there is one", () => {
    render(<ScoringStep initial={{ ...view, scorer: "AI" }} />);
    expect(screen.getAllByRole("radio")[0]).toHaveAttribute("aria-label", "Your AI");
    expect(screen.getByText("Recommended")).toBeInTheDocument();
  });
});
