import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { HomeView } from "./home-view";

beforeEach(() => {
  delete document.documentElement.dataset.theme;
  vi.stubGlobal("matchMedia", (query: string) => ({ matches: false, media: query, addEventListener: () => {}, removeEventListener: () => {} }));
});
afterEach(() => vi.unstubAllGlobals());

describe("the front door (hunt)", () => {
  it("says what hunt is and leads a copy that has an owner to sign-in", () => {
    render(<HomeView where="server" passwordSet />);
    expect(screen.getByRole("heading", { level: 1, name: "Your job search, kept with you." })).toBeInTheDocument();
    for (const link of screen.getAllByRole("link", { name: "Sign in" })) expect(link).toHaveAttribute("href", "/login");
    expect(screen.getByText(/private copy of hunt, running on its own server/)).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Set up your copy" })).not.toBeInTheDocument();
  });

  it("leads a new copy to the first-run page, and says it has no owner yet", () => {
    render(<HomeView where="server" passwordSet={false} />);
    for (const link of screen.getAllByRole("link", { name: "Set up your copy" })) expect(link).toHaveAttribute("href", "/first-run");
    expect(screen.getByText(/new and has no owner yet/)).toBeInTheDocument();
  });

  it("says the data is on this computer when opened at the computer, and on this server otherwise", () => {
    const { unmount } = render(<HomeView where="computer" passwordSet />);
    expect(screen.getByText("It stays on this computer")).toBeInTheDocument();
    expect(screen.getByText(/runs on your own computer/)).toBeInTheDocument();
    unmount();
    render(<HomeView where="server" passwordSet />);
    expect(screen.getByText("It stays on this server")).toBeInTheDocument();
  });

  it("walks through the four steps, each with a picture that is only decoration", () => {
    render(<HomeView where="computer" passwordSet />);
    const headings = screen.getAllByRole("heading", { level: 2 }).map((heading) => heading.textContent);
    expect(headings.slice(0, 4)).toEqual(["Find roles worth your time", "A resume and letter for each role", "Apply the way the posting asks", "Know where every application stands"]);
    // The made-up board and screens are marked as decoration, and say so.
    expect(screen.getByText(/made-up postings/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Move to Interview|Send|Fetch/ })).not.toBeInTheDocument();
  });

  it("offers a light and dark switch, remembered like the sidebar's", async () => {
    render(<HomeView where="computer" passwordSet />);
    await userEvent.click(screen.getByRole("button", { name: "Dark mode" }));
    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(document.cookie).toContain("dossier_theme=dark");
    expect(screen.getByRole("button", { name: "Light mode" })).toBeInTheDocument();
  });

  it("opens the source, privacy and security pages in a new tab, safely", () => {
    render(<HomeView where="computer" passwordSet />);
    for (const name of ["Source", "Privacy", "Security"]) {
      const link = screen.getByRole("link", { name });
      expect(link.getAttribute("href")).toMatch(/^https:\/\/github\.com\/SaddockAime\/hunt/);
      expect(link).toHaveAttribute("target", "_blank");
      expect(link).toHaveAttribute("rel", "noopener noreferrer");
    }
  });

  it("says nothing about what built it or where it's hosted", () => {
    const { container } = render(<HomeView where="server" passwordSet />);
    expect(container.textContent).not.toMatch(/andasy|built with/i);
  });
});
