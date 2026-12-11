import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ComponentProps } from "react";
import { describe, expect, it, vi } from "vitest";

import { getStarted } from "@/lib/get-started";

import { hideGetStarted } from "./actions";
import { GetStartedCard } from "./get-started-card";

vi.mock("next/link", () => ({ default: ({ href, ...props }: ComponentProps<"a">) => <a href={href} {...props} /> }));
vi.mock("./actions", () => ({ hideGetStarted: vi.fn(async () => ({ ok: true, data: null })) }));
vi.mock("@/components/toast", () => ({ toastResult: (result: unknown) => result }));

const list = getStarted({ profile: true, ai: false, letter: false, jobs: true, agent: false, mail: false, notifications: false, backup: false });

describe("GetStartedCard (hunt)", () => {
  it("shows how far along it is, each step a link that says whether it's done", () => {
    render(<GetStartedCard items={list.items} done={list.done} />);
    const card = screen.getByRole("region", { name: "Get started" });
    expect(card).toHaveTextContent("2 of 8 done.");
    const links = within(card).getAllByRole("link");
    expect(links).toHaveLength(8);
    expect(links[0]).toHaveAccessibleName(/^Say which levels.*Done\., done$/);
    expect(links[0]).toHaveAttribute("href", "/profile");
    expect(within(card).getByRole("link", { name: /^Choose an AI provider \(optional\)/ })).toHaveAccessibleName(/not done yet$/);
  });

  it("hides for good when asked", async () => {
    render(<GetStartedCard items={list.items} done={list.done} />);
    await userEvent.click(screen.getByRole("button", { name: "Hide this list" }));
    expect(hideGetStarted).toHaveBeenCalledWith({});
    expect(screen.queryByRole("region", { name: "Get started" })).not.toBeInTheDocument();
  });
});
