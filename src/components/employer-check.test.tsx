import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { checkEmployerNow } from "@/lib/safety/actions";
import type { EmployerFindings } from "@/lib/safety/employer";

import { EmployerCheck, lookUpLinks } from "./employer-check";

vi.mock("@/lib/safety/actions", () => ({ checkEmployerNow: vi.fn() }));

const found = (extra: Partial<EmployerFindings> = {}): EmployerFindings => ({
  company: "Acme Relief",
  site: "https://www.acmerelief.org",
  from: "email",
  reached: "ok",
  title: "Acme Relief: clean water for East Africa",
  description: "We build and repair water points with district partners.",
  about: "Acme Relief was founded in 2009 in Kigali and works in four countries.",
  careers: true,
  emails: ["jobs@acmerelief.org"],
  registeredAt: "2009-03-14T00:00:00.000Z",
  flags: [
    { code: "old-domain", level: "good", text: "acmerelief.org has been registered since 2009" },
    { code: "careers-page", level: "good", text: "acmerelief.org has a careers page: look for this job there" },
  ],
  brief: null,
  checkedAt: "2026-12-10T12:00:00.000Z",
  ...extra,
});

const posting = { company: "Acme Relief", url: "https://jobs.example/1", description: "Field officer. Write to jobs@acmerelief.org." };

beforeEach(() => vi.mocked(checkEmployerNow).mockReset());

describe("Check this employer (hunt)", () => {
  it("looks the employer up on a press and shows the site's own words, its age and the signs", async () => {
    vi.mocked(checkEmployerNow).mockResolvedValue({ ok: true, data: found() });
    render(<EmployerCheck {...posting} />);
    const panel = screen.getByRole("region", { name: "Employer check" });
    expect(within(panel).getByText(/Nothing about you is sent/)).toBeInTheDocument();

    await userEvent.click(within(panel).getByRole("button", { name: "Check this employer" }));
    expect(checkEmployerNow).toHaveBeenCalledWith({ ...posting, again: false });
    expect(within(panel).getByRole("link", { name: /acmerelief\.org/ })).toHaveAttribute("href", "https://www.acmerelief.org");
    expect(within(panel).getByText(/from the address the posting gives to write to/)).toBeInTheDocument();
    expect(within(panel).getByText("Acme Relief: clean water for East Africa")).toBeInTheDocument();
    expect(within(panel).getByText(/founded in 2009 in Kigali/)).toBeInTheDocument();
    expect(within(panel).getByText("Web address registered in March 2009.")).toBeInTheDocument();
    expect(within(panel).getAllByText("In its favour:")).toHaveLength(2);
    expect(within(panel).getByText(/can't prove an employer is real/)).toBeInTheDocument();
    expect(within(panel).queryByText(/Nothing about you is sent/)).not.toBeInTheDocument();
    expect(within(panel).queryByText(/\bsafe\b/i)).not.toBeInTheDocument();

    // Check again asks anew.
    await userEvent.click(within(panel).getByRole("button", { name: "Check again" }));
    expect(checkEmployerNow).toHaveBeenLastCalledWith({ ...posting, again: true });
  });

  it("shows what the page already has, warnings and the AI's summary included", () => {
    render(
      <EmployerCheck
        {...posting}
        initial={found({
          registeredAt: "2026-11-01T00:00:00.000Z",
          flags: [{ code: "new-domain", level: "caution", text: "acmerelief.org was registered only 5 weeks ago. Scam sites are often this new" }],
          brief: { summary: "A water charity working in East Africa.", concerns: ["The posting names no office address."], questions: ["Who would I report to?"] },
        })}
      />,
    );
    expect(screen.getByText("Checked 10 Dec 2026", { exact: false })).toBeInTheDocument();
    expect(screen.getByText("Warning:")).toBeInTheDocument();
    expect(screen.getByText("A water charity working in East Africa.")).toBeInTheDocument();
    expect(within(screen.getByRole("list", { name: "What gives pause" })).getByText("The posting names no office address.")).toBeInTheDocument();
    expect(within(screen.getByRole("list", { name: "Worth asking" })).getByText("Who would I report to?")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Check this employer" })).not.toBeInTheDocument();
  });

  it("says so when the posting leads to no site, when a site refuses, and when the registry is silent", () => {
    const { rerender } = render(<EmployerCheck {...posting} initial={found({ site: "", from: null, reached: "none", title: "", description: "", about: "", careers: false, emails: [], registeredAt: null, flags: [] })} />);
    expect(screen.getByText(/leads to no website of the employer's own/)).toBeInTheDocument();
    expect(screen.queryByText(/registry/)).not.toBeInTheDocument();

    rerender(<EmployerCheck key="refused" {...posting} initial={found({ reached: "refused", title: "", description: "", about: "", careers: false, emails: [], registeredAt: null, flags: [] })} />);
    expect(screen.getByText(/asks programs not to read it, so hunt left it alone/)).toBeInTheDocument();
    expect(screen.getByText(/The registry doesn't say/)).toBeInTheDocument();
  });

  it("shows why a look-up failed", async () => {
    vi.mocked(checkEmployerNow).mockResolvedValue({ ok: false, error: "Something went wrong. Try again." });
    render(<EmployerCheck {...posting} />);
    await userEvent.click(screen.getByRole("button", { name: "Check this employer" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Something went wrong. Try again.");
  });

  it("offers searches for the user's own browser, and none without a company name", () => {
    render(<EmployerCheck {...posting} />);
    const scam = screen.getByRole("link", { name: /Search “Acme Relief” with “scam”/ });
    expect(scam).toHaveAttribute("href", `https://duckduckgo.com/?q=${encodeURIComponent('"Acme Relief" scam OR fraud')}`);
    expect(scam).toHaveAttribute("rel", "noopener noreferrer");
    expect(lookUpLinks("Acme Relief")).toHaveLength(3);
    expect(lookUpLinks("  ")).toEqual([]);
  });
});
