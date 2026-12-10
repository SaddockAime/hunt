import { act, render, screen } from "@testing-library/react";
import type { ComponentProps } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { lookUpAppliedBefore } from "@/lib/apply-actions";

import { AppliedBeforeLine } from "./applied-before-line";

vi.mock("next/link", () => ({ default: ({ href, ...props }: ComponentProps<"a">) => <a href={href} {...props} /> }));
vi.mock("@/lib/apply-actions", () => ({ lookUpAppliedBefore: vi.fn() }));

const found = (line: string, latestId: string | null = "old-1") => ({ ok: true as const, data: { line, latestId } });
/** Lets the typing pause pass and the answer arrive. */
const settle = () => act(() => vi.advanceTimersByTimeAsync(400));

beforeEach(() => {
  vi.useFakeTimers();
  vi.mocked(lookUpAppliedBefore).mockReset();
});
afterEach(() => vi.useRealTimers());

describe("“You applied there before” in New application (hunt)", () => {
  it("looks the company up once its name settles, and says what was sent with a way to it", async () => {
    vi.mocked(lookUpAppliedBefore).mockResolvedValue(found("You applied to Ledgerly for Product Designer on 3 Oct 2026."));
    render(<AppliedBeforeLine company=" Ledgerly " />);
    expect(screen.queryByRole("note")).not.toBeInTheDocument();
    await settle();
    expect(lookUpAppliedBefore).toHaveBeenCalledWith({ company: "Ledgerly" });
    expect(screen.getByRole("note")).toHaveTextContent("You applied to Ledgerly for Product Designer on 3 Oct 2026. Open it (opens in a new tab) Make sure this isn't the same job twice.");
    expect(screen.getByRole("link", { name: /Open it/ })).toHaveAttribute("href", "/applications/old-1");
  });

  it("says nothing when nothing was sent there, or while there's no company", async () => {
    vi.mocked(lookUpAppliedBefore).mockResolvedValue(found("", null));
    const { rerender } = render(<AppliedBeforeLine company="Northwind" />);
    await settle();
    expect(screen.queryByRole("note")).not.toBeInTheDocument();
    rerender(<AppliedBeforeLine company="  " />);
    await settle();
    expect(lookUpAppliedBefore).toHaveBeenCalledTimes(1);
  });

  it("asks once while the name is being typed, and drops an answer for a name since changed", async () => {
    vi.mocked(lookUpAppliedBefore).mockResolvedValue(found("You applied to Ledgerly for Product Designer on 3 Oct 2026."));
    const { rerender } = render(<AppliedBeforeLine company="Led" />);
    rerender(<AppliedBeforeLine company="Ledger" />);
    rerender(<AppliedBeforeLine company="Ledgerly" />);
    await settle();
    expect(lookUpAppliedBefore).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("note")).toBeInTheDocument();
    // The name changes: the old line goes at once, before the new answer.
    rerender(<AppliedBeforeLine company="Kestrel" />);
    expect(screen.queryByRole("note")).not.toBeInTheDocument();
  });
});
