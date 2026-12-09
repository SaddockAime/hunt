import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { CoffeeLink, DiscordLink, RepositoryLink } from "./repository-link";
import { SidebarFrame } from "./sidebar-frame";

afterEach(() => {
  document.cookie = "dossier_sidebar=; max-age=0; path=/";
});

function renderLinks(initialCollapsed = false) {
  render(
    <SidebarFrame initialCollapsed={initialCollapsed} brand={<span>hunt</span>}>
      <DiscordLink />
      <RepositoryLink />
      <CoffeeLink />
    </SidebarFrame>,
  );
  return { repository: screen.getByRole("link", { name: "Star on GitHub (opens in a new tab)" }) };
}

describe("DiscordLink, RepositoryLink and CoffeeLink", () => {
  it("open hunt's repository in a new tab, and show no Discord or donation link while hunt has none", () => {
    const { repository } = renderLinks();
    expect(repository).toHaveAttribute("href", "https://github.com/SaddockAime/hunt");
    expect(repository).toHaveAttribute("target", "_blank");
    expect(repository).toHaveAttribute("rel", "noopener noreferrer");
    expect(repository).not.toHaveAttribute("title");
    expect(screen.queryByRole("link", { name: /Discord/ })).toBeNull();
    expect(screen.queryByRole("link", { name: /coffee/ })).toBeNull();
  });

  it("keeps its name and gets a tooltip while the sidebar is collapsed", () => {
    const { repository } = renderLinks(true);
    expect(repository).toHaveAttribute("title", "Star on GitHub");
  });
});
