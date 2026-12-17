import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { toast } from "@/components/toast";
import { describeCallFailure, isNavigation } from "@/lib/call-action";
import { messages } from "@/lib/messages";

import { useSafeTransition } from "./use-safe-transition";

// The real toastCallFailure, over a toast that's only recorded.
vi.mock("@/components/toast", () => ({
  toast: vi.fn(),
  toastCallFailure: (error: unknown) => {
    if (isNavigation(error)) throw error;
    toast(describeCallFailure(error), { error: true });
  },
}));

afterEach(() => vi.restoreAllMocks());

describe("useSafeTransition", () => {
  it("shows a call that threw as an error toast and ends the transition, instead of replacing the screen", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { result } = renderHook(() => useSafeTransition());
    await act(async () => {
      result.current[1](async () => {
        throw new TypeError("Failed to fetch");
      });
    });
    expect(toast).toHaveBeenCalledWith(messages.offline, { error: true });
    expect(result.current[0]).toBe(false);
  });

  it("runs what doesn't fail as React would", async () => {
    const ran = vi.fn();
    const { result } = renderHook(() => useSafeTransition());
    await act(async () => {
      result.current[1](async () => {
        ran();
      });
    });
    expect(ran).toHaveBeenCalled();
    expect(toast).not.toHaveBeenCalled();
  });
});
