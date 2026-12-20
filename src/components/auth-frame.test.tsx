import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { AuthFrame } from "./auth-frame";

const state = vi.hoisted(() => ({ desktop: false, scheme: undefined as string | undefined }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: (name: string) => (name === "dossier_theme" && state.scheme ? { value: state.scheme } : undefined) }) }));
vi.mock("@/lib/desktop", () => ({ isDesktopApp: () => state.desktop }));
vi.mock("next/link", () => ({ default: ({ href, ...props }: React.ComponentProps<"a">) => <a href={href} {...props} /> }));

beforeEach(() => {
  state.desktop = false;
  state.scheme = undefined;
  delete document.documentElement.dataset.theme;
  vi.stubGlobal("matchMedia", (query: string) => ({ matches: false, media: query, addEventListener: () => {}, removeEventListener: () => {} }));
});
afterEach(() => vi.unstubAllGlobals());

describe("the frame of the sign-in pages (hunt)", () => {
  it("leads back to the front door from the name and from a plain link", async () => {
    render(await AuthFrame({ children: <p>The form</p> }));
    expect(screen.getByRole("link", { name: "hunt, back to the start" })).toHaveAttribute("href", "/");
    expect(screen.getByRole("link", { name: "About hunt" })).toHaveAttribute("href", "/");
    expect(screen.getByText("The form")).toBeInTheDocument();
  });

  it("has the same light and dark switch as the front door", async () => {
    render(await AuthFrame({ children: <p>The form</p> }));
    await userEvent.click(screen.getByRole("button", { name: "Dark mode" }));
    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(document.cookie).toContain("dossier_theme=dark");
  });

  it("starts from the scheme chosen before, which the root layout has set", async () => {
    state.scheme = "dark";
    document.documentElement.dataset.theme = "dark";
    render(await AuthFrame({ children: <p>The form</p> }));
    expect(screen.getByRole("button", { name: "Light mode" })).toBeInTheDocument();
  });

  it("has no front door to go back to in the desktop app, but keeps the switch", async () => {
    state.desktop = true;
    render(await AuthFrame({ children: <p>The form</p> }));
    expect(screen.queryByRole("link", { name: /back to the start|About hunt/ })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /mode$/ })).toBeInTheDocument();
  });

  it("is laid out like the front door: the name at the left, the switch and About hunt at the right", async () => {
    render(await AuthFrame({ children: <p>The form</p> }));
    const header = screen.getByRole("banner");
    expect(header.className).toContain("max-w-[1120px]");
    const [name, about] = [screen.getByRole("link", { name: "hunt, back to the start" }), screen.getByRole("link", { name: "About hunt" })];
    expect(header.firstElementChild).toBe(name);
    expect(header.lastElementChild).toContainElement(about);
    expect(header.lastElementChild).toContainElement(screen.getByRole("button", { name: "Dark mode" }));
  });
});
