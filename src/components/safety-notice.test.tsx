import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { checkPosting } from "@/lib/safety/rules";

import { SafetyNotice, SafetyTag } from "./safety-notice";

const LONG = "We are hiring a field officer in Kigali to plan and deliver activities with district partners, write donor reports and manage a small budget. ".repeat(3);
const check = (extra: string, source?: string) => checkPosting({ title: "Field Officer", company: "Acme Relief", description: `${LONG}\n${extra}`, url: "https://acmerelief.org/jobs/1", source });

describe("the safety notice (hunt)", () => {
  it("says a scam is one, what to do, and quotes the posting", () => {
    render(<SafetyNotice check={check("Shortlisted candidates must pay a registration fee before the interview.")} />);
    const notice = screen.getByRole("region", { name: "Safety check" });
    expect(within(notice).getByText("Likely a scam")).toBeInTheDocument();
    expect(within(notice).getByText(/Don't pay anything/)).toBeInTheDocument();
    expect(within(notice).getByText("“Shortlisted candidates must pay a registration fee before the interview.”")).toBeInTheDocument();
  });

  it("asks to check first on two cautions, and never calls a posting safe", () => {
    const { rerender } = render(<SafetyNotice check={check("Send your CV to acme.hr@gmail.com.\nHurry, limited slots available!")} />);
    expect(screen.getByText("Check before you apply")).toBeInTheDocument();
    expect(screen.getAllByText("Warning:")).toHaveLength(2);

    rerender(<SafetyNotice check={check("", "RELIEFWEB")} />);
    expect(screen.getByText("No warning signs found")).toBeInTheDocument();
    expect(screen.getByText(/can't tell you the employer is real/)).toBeInTheDocument();
    expect(screen.getByText("In its favour:")).toBeInTheDocument();
    expect(screen.queryByText(/safe/i)).not.toBeInTheDocument();
  });

  it("tags a row only when there's a reason to stop", () => {
    const { container, rerender } = render(<SafetyTag verdict="clear" />);
    expect(container).toBeEmptyDOMElement();
    rerender(<SafetyTag verdict="check" />);
    expect(screen.getByText("Check first")).toBeInTheDocument();
    rerender(<SafetyTag verdict="scam" />);
    expect(screen.getByText("Likely a scam")).toBeInTheDocument();
  });
});
