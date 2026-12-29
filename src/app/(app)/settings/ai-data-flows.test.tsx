import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { AiDataFlows } from "./ai-data-flows";

describe("AiDataFlows (E34-4)", () => {
  it("lists what leaves the server for a hosted provider, and what stays", () => {
    render(<AiDataFlows provider="ANTHROPIC" />);
    const column = screen.getByRole("region", { name: "Where your data goes" });
    expect(column).toHaveTextContent("With Anthropic chosen, here's what leaves this server, and when. How long it's kept depends on your account with Anthropic.");
    expect(within(column).getAllByRole("listitem").map((item) => item.querySelector(".font-medium")?.textContent)).toEqual([
      "Your profile and the posting, leaves this server",
      "A resume you import, leaves this server",
      "A reply you paste, leaves this server",
      "Your password and keys, stays here",
      "Your applications and notes, stays here",
    ]);
    expect(within(column).getByRole("link", { name: /Read the privacy page/ })).toHaveAttribute("href", "/privacy");
  });

  it("names no company for an OpenAI-compatible server, which is whoever runs the address", () => {
    render(<AiDataFlows provider="OPENAI" />);
    const column = screen.getByRole("region", { name: "Where your data goes" });
    expect(column).toHaveTextContent("How long it's kept is up to whoever runs it.");
    expect(column).toHaveTextContent("Sent to your AI server when it tailors a resume or letter");
  });
});
