import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ComponentProps } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { NavLinks } from "./nav-links";
import { SidebarFrame } from "./sidebar-frame";

// hunt: on a phone or a narrow window, the sidebar is a menu behind a tab bar.
let pathname = "/";
vi.mock("next/navigation", () => ({ usePathname: () => pathname, useSearchParams: () => new URLSearchParams() }));
vi.mock("next/link", () => ({
  default: ({ href, ...props }: ComponentProps<"a">) => <a href={href} {...props} />,
}));

let narrow = true;
beforeEach(() => {
  narrow = true;
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: query.includes("max-width") ? narrow : query.includes("min-width") ? !narrow : false,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
});
afterEach(() => {
  pathname = "/";
  vi.unstubAllGlobals();
});

function renderShell(counts?: Record<string, number>) {
  return render(
    <SidebarFrame initialCollapsed={false} counts={counts} brand={<span>hunt</span>}>
      <NavLinks />
    </SidebarFrame>,
  );
}

const tabs = () => screen.getByRole("navigation", { name: "Shortcuts" });
const sidebar = () => screen.getByRole("complementary", { name: "Sidebar" });

describe("the phone's tab bar", () => {
  it("keeps the places used most in reach, the current one marked", () => {
    pathname = "/jobs";
    renderShell();
    expect(within(tabs()).getAllByRole("link").map((link) => link.textContent)).toEqual(["Dashboard", "To apply", "Positions", "Applications"]);
    expect(within(tabs()).getByRole("link", { name: "Positions" })).toHaveAttribute("aria-current", "page");
    expect(within(tabs()).getByRole("link", { name: "Dashboard" })).not.toHaveAttribute("aria-current");
  });

  it("says how many drafts wait to go out", () => {
    renderShell({ "/apply": 3 });
    expect(within(tabs()).getByRole("link", { name: "To apply 3 waiting" })).toBeInTheDocument();
  });

  it("isn't there on a wide window, where the sidebar is", () => {
    narrow = false;
    renderShell();
    expect(screen.queryByRole("navigation", { name: "Shortcuts" })).not.toBeInTheDocument();
    // One link to each place.
    expect(screen.getAllByRole("link", { name: "Applications" })).toHaveLength(1);
  });
});

describe("the menu", () => {
  it("opens the whole sidebar over the page, focus on its first link", async () => {
    renderShell();
    const menu = within(tabs()).getByRole("button", { name: "Menu" });
    expect(menu).toHaveAttribute("aria-expanded", "false");
    expect(menu).toHaveAttribute("aria-controls", "sidebar");
    expect(sidebar()).toHaveClass("max-lg:hidden");

    await userEvent.click(menu);
    expect(menu).toHaveAttribute("aria-expanded", "true");
    expect(sidebar()).not.toHaveClass("max-lg:hidden");
    expect(sidebar()).toHaveClass("max-lg:fixed");
    expect(sidebar().querySelector("a[href], button")).toHaveFocus();
  });

  it("shows its labels even when the sidebar was left collapsed", async () => {
    render(
      <SidebarFrame initialCollapsed brand={<span>hunt</span>}>
        <NavLinks />
      </SidebarFrame>,
    );
    expect(sidebar()).toHaveAttribute("data-collapsed", "true");
    await userEvent.click(within(tabs()).getByRole("button", { name: "Menu" }));
    expect(sidebar()).not.toHaveAttribute("data-collapsed");
  });

  it("closes with Escape, and focus goes back to the Menu button", async () => {
    renderShell();
    const menu = within(tabs()).getByRole("button", { name: "Menu" });
    await userEvent.click(menu);
    await userEvent.keyboard("{Escape}");
    expect(menu).toHaveAttribute("aria-expanded", "false");
    expect(sidebar()).toHaveClass("max-lg:hidden");
    expect(menu).toHaveFocus();
  });

  it("closes with its own close button", async () => {
    renderShell();
    const menu = within(tabs()).getByRole("button", { name: "Menu" });
    await userEvent.click(menu);
    await userEvent.click(within(sidebar()).getByRole("button", { name: "Close menu" }));
    expect(menu).toHaveAttribute("aria-expanded", "false");
  });

  it("closes when a page opens", async () => {
    const { rerender } = renderShell();
    const menu = within(tabs()).getByRole("button", { name: "Menu" });
    await userEvent.click(menu);
    pathname = "/settings";
    act(() =>
      rerender(
        <SidebarFrame initialCollapsed={false} brand={<span>hunt</span>}>
          <NavLinks />
        </SidebarFrame>,
      ),
    );
    expect(within(tabs()).getByRole("button", { name: "Menu" })).toHaveAttribute("aria-expanded", "false");
  });
});
