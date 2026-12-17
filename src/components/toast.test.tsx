import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { messages } from "@/lib/messages";

import {
  ERROR_TOAST_DURATION_MS,
  toast,
  TOAST_DURATION_MS,
  Toaster,
  toastResult,
} from "./toast";

describe("toasts", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    // Let the last toast expire so the next test starts empty.
    act(() => vi.runAllTimers());
    vi.useRealTimers();
  });

  it("shows a toast in a polite live region and hides it after 3.2 s", () => {
    render(<Toaster />);
    const region = screen.getByRole("status");
    expect(region).toHaveAttribute("aria-live", "polite");
    expect(region).toBeEmptyDOMElement();

    act(() => toast("Marked as sent. Fingers crossed!"));
    expect(region).toHaveTextContent("Marked as sent. Fingers crossed!");

    act(() => vi.advanceTimersByTime(TOAST_DURATION_MS - 1));
    expect(region).toHaveTextContent("Marked as sent.");
    act(() => vi.advanceTimersByTime(1));
    expect(region).toBeEmptyDOMElement();
  });

  it("replaces the current toast and restarts the timer", () => {
    render(<Toaster />);
    const region = screen.getByRole("status");
    act(() => toast("First"));
    act(() => vi.advanceTimersByTime(3000));
    act(() => toast("Second"));
    expect(region).toHaveTextContent(/^Second$/);

    act(() => vi.advanceTimersByTime(3000));
    expect(region).toHaveTextContent("Second");
    act(() => vi.advanceTimersByTime(200));
    expect(region).toBeEmptyDOMElement();
  });

  it("shows an action's toast or its error", () => {
    render(<Toaster />);
    const region = screen.getByRole("status");

    act(() => void toastResult({ ok: true, data: null, toast: "Saved." }));
    expect(region).toHaveTextContent("Saved.");

    // An error is announced at once, in the alert region, and stays longer.
    act(() => void toastResult({ ok: false, error: "That theme is in use." }));
    expect(screen.getByRole("alert")).toHaveTextContent("That theme is in use.");
    expect(region).toBeEmptyDOMElement();

    // A quiet success changes nothing, and the error is still there.
    const quiet = { ok: true as const, data: 1 };
    let returned: unknown;
    act(() => {
      returned = toastResult(quiet);
    });
    expect(returned).toBe(quiet);
    expect(screen.getByRole("alert")).toHaveTextContent("That theme is in use.");
  });

  it("keeps an error on screen longer than a confirmation, and lets nothing replace it unread", () => {
    render(<Toaster />);
    const alert = screen.getByRole("alert");
    act(() => toast("Couldn't save.", { error: true }));
    act(() => toast("Saved."));
    // The confirmation waits behind the error.
    expect(alert).toHaveTextContent("Couldn't save.");
    expect(screen.getByRole("status")).toBeEmptyDOMElement();

    act(() => vi.advanceTimersByTime(TOAST_DURATION_MS + 100));
    expect(alert).toHaveTextContent("Couldn't save.");
    act(() => vi.advanceTimersByTime(ERROR_TOAST_DURATION_MS - TOAST_DURATION_MS));
    expect(alert).toBeEmptyDOMElement();
    expect(screen.getByRole("status")).toHaveTextContent("Saved.");
  });

  it("shows errors in the order they came, and a repeat of one only once", () => {
    render(<Toaster />);
    const alert = screen.getByRole("alert");
    act(() => toast("One.", { error: true }));
    act(() => toast("One.", { error: true }));
    act(() => toast("Two.", { error: true }));
    expect(alert).toHaveTextContent(/^One\.$/);
    act(() => vi.advanceTimersByTime(ERROR_TOAST_DURATION_MS));
    expect(alert).toHaveTextContent(/^Two\.$/);
    act(() => vi.advanceTimersByTime(ERROR_TOAST_DURATION_MS));
    expect(alert).toBeEmptyDOMElement();
  });

  it("says what to fix when input was refused, using the field's own words", () => {
    render(<Toaster />);
    act(() => void toastResult({ ok: false, error: messages.invalidInput, fieldErrors: { name: ["Enter a name."] } }));
    expect(screen.getByRole("alert")).toHaveTextContent(/^Enter a name\.$/);
  });

  it("shows an unexpected failure's reference, to find it in the server log", () => {
    render(<Toaster />);
    act(() => void toastResult({ ok: false, error: messages.unexpected, errorId: "k3f9x2" }));
    expect(screen.getByRole("alert")).toHaveTextContent(`${messages.unexpected} (reference k3f9x2)`);
  });

  it("says so when a call to the server was dropped and nothing was there to catch it", () => {
    render(<Toaster />);
    act(() => {
      window.dispatchEvent(Object.assign(new Event("unhandledrejection"), { reason: new TypeError("Failed to fetch") }));
    });
    expect(screen.getByRole("alert")).toHaveTextContent(messages.offline);
    // A bug elsewhere is no business of the toast's.
    act(() => vi.runAllTimers());
    act(() => {
      window.dispatchEvent(Object.assign(new Event("unhandledrejection"), { reason: new TypeError("x is undefined") }));
    });
    expect(screen.getByRole("alert")).toBeEmptyDOMElement();
  });

  it("offers Sign in when the session has ended", () => {
    const assign = vi.fn();
    vi.stubGlobal("location", { ...window.location, assign });
    render(<Toaster />);
    act(() => void toastResult({ ok: false, error: messages.signedOut }));
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
    expect(assign).toHaveBeenCalledWith("/login");
    vi.unstubAllGlobals();
  });

  it("shows an action button that runs once and closes the toast", () => {
    const onUndo = vi.fn();
    render(<Toaster />);
    act(() => toast("Marked as sent.", { action: { label: "Undo", onClick: onUndo } }));

    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(onUndo).toHaveBeenCalledOnce();
    expect(screen.getByRole("status")).toBeEmptyDOMElement();
  });

  it("keeps a toast with an action until it's dismissed", () => {
    render(<Toaster />);
    act(() => toast("Marked as sent.", { action: { label: "Undo", onClick: () => {} } }));
    // It has no timer at all, so not even running every pending one takes it away.
    act(() => vi.runAllTimers());
    expect(screen.getByRole("button", { name: "Undo" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));
    expect(screen.getByRole("status")).toBeEmptyDOMElement();
  });

  it("pauses while hovered or focused, and never pauses the next toast", () => {
    render(<Toaster />);
    act(() => toast("Saved."));
    const message = screen.getByText("Saved.");

    fireEvent.mouseEnter(message);
    act(() => vi.advanceTimersByTime(TOAST_DURATION_MS * 2));
    expect(message).toBeInTheDocument();

    // Replaced while still hovered: the new toast times out normally.
    act(() => toast("Something else."));
    act(() => vi.advanceTimersByTime(TOAST_DURATION_MS));
    expect(screen.getByRole("status")).toBeEmptyDOMElement();
  });
});
