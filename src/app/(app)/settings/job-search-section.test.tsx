import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { JobSource } from "@/lib/job-search/search";
import { SOURCE_INFO, type JobKeyState, type JobSearchSettingsView, type PortalView } from "@/lib/job-search/sources";

import { savePortalField, savePortalKey, setPortalOn, testPortal, updateSettings } from "./actions";
import { JobSearchSection } from "./job-search-section";

vi.mock("./actions", () => ({
  setPortalOn: vi.fn(),
  savePortalField: vi.fn(),
  savePortalKey: vi.fn(),
  testPortal: vi.fn(),
  updateSettings: vi.fn(),
}));
vi.mock("@/lib/safety/actions", () => ({ neverShowCompany: vi.fn(), showCompanyAgain: vi.fn() }));
vi.mock("@/components/toast", () => ({ toast: vi.fn(), toastResult: (result: unknown) => result }));

type Change = { on?: boolean; host?: string; appId?: string; keyState?: JobKeyState };

function portalView(id: JobSource, change: Change = {}): PortalView {
  const key = (label: string) => ({ name: "key", label, type: "secret" as const, keyState: change.keyState ?? "none" });
  const fields: PortalView["fields"] =
    id === "JSEARCH"
      ? [key("API key"), { name: "host", label: "Key from", type: "choice", value: change.host ?? "openwebninja", options: [{ value: "openwebninja", label: "OpenWeb Ninja" }, { value: "rapidapi", label: "RapidAPI" }] }]
      : id === "ADZUNA"
        ? [{ name: "appId", label: "App ID", type: "text", value: change.appId ?? "" }, key("App key")]
        : [];
  const { name, description, tag, keyUrl, quotaPeriod, countries, kinds } = SOURCE_INFO[id];
  return { id, name, description, tag, keyUrl, quotaPeriod, countries: countries ? [...countries] : null, kinds: [...kinds], on: change.on ?? false, fields };
}

const viewOf = (changes: Partial<Record<JobSource, Change>> = {}): JobSearchSettingsView => ({
  portals: ["JSEARCH", "ADZUNA", "FREEHIRE"].map((id) => portalView(id, changes[id])),
});

beforeEach(() => {
  vi.mocked(setPortalOn).mockReset().mockImplementation(async ({ portal, on }) => ({ ok: true, data: viewOf({ [portal]: { on } }) }));
  vi.mocked(savePortalField).mockReset().mockImplementation(async ({ portal, field, value }) => ({ ok: true, data: viewOf({ [portal]: { on: true, [field]: value } }) }));
  vi.mocked(savePortalKey).mockReset().mockResolvedValue({ ok: true, data: viewOf({ JSEARCH: { on: true, keyState: "set" } }) });
  vi.mocked(testPortal).mockReset().mockResolvedValue({ ok: true, data: { connected: true, seconds: 0.8 } });
});

describe("JobSearchSection", () => {
  it("lists every portal with its own switch, all off by default", () => {
    render(<JobSearchSection admin initial={viewOf()} />);
    expect(screen.getByRole("heading", { name: "Job sources" })).toBeInTheDocument();
    expect(screen.getAllByRole("switch").map((toggle) => toggle.getAttribute("aria-checked"))).toEqual(["false", "false", "false"]);
    for (const name of ["JSearch", "Adzuna", "FreeHire"]) expect(screen.getByRole("switch", { name: new RegExp(`^${name}`) })).toBeInTheDocument();
    expect(screen.queryByRole("note")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Test connection/ })).not.toBeInTheDocument();
  });

  it("only says which sources a search asks to someone who doesn't run the copy (hunt)", () => {
    const { rerender } = render(<JobSearchSection admin={false} initial={viewOf({ JSEARCH: { on: true }, FREEHIRE: { on: true } })} />);
    expect(screen.getByText("A search asks JSearch, FreeHire.")).toBeInTheDocument();
    expect(screen.queryByRole("switch")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("API key")).not.toBeInTheDocument();
    // Their own archive days and blocked companies stay theirs.
    expect(screen.getByRole("combobox", { name: "Move untouched postings to the archive after" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Companies you never want to see" })).toBeInTheDocument();

    rerender(<JobSearchSection key="none" admin={false} initial={viewOf()} />);
    expect(screen.getByText("A search asks no job source yet: whoever runs this copy of hunt switches them on.")).toBeInTheDocument();
  });

  it("switches several portals on, each saying what's sent to it", async () => {
    const { rerender } = render(<JobSearchSection admin initial={viewOf()} />);
    await userEvent.click(screen.getByRole("switch", { name: /^JSearch/ }));
    expect(setPortalOn).toHaveBeenCalledWith({ portal: "JSEARCH", on: true });
    expect(screen.getByRole("note")).toHaveTextContent("Your searches (keywords, place and filters) go to JSearch. Nothing from your profile does.");
    expect(screen.getByRole("link", { name: "OpenWeb Ninja" })).toHaveAttribute("href", "https://www.openwebninja.com/api/jsearch");

    rerender(<JobSearchSection admin key="two" initial={viewOf({ JSEARCH: { on: true }, FREEHIRE: { on: true } })} />);
    expect(screen.getAllByRole("note")).toHaveLength(2);
    expect(screen.getByText("No key needed.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Test connection to JSearch" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Test connection to FreeHire" })).toBeInTheDocument();
  });

  it("switches a portal off", async () => {
    render(<JobSearchSection admin initial={viewOf({ ADZUNA: { on: true } })} />);
    await userEvent.click(screen.getByRole("switch", { name: /^Adzuna/ }));
    expect(setPortalOn).toHaveBeenCalledWith({ portal: "ADZUNA", on: false });
  });

  it("saves a key when you leave the field, then forgets it in the browser", async () => {
    render(<JobSearchSection admin initial={viewOf({ JSEARCH: { on: true } })} />);
    await userEvent.type(screen.getByLabelText("API key"), "ak_secret");
    await userEvent.tab();
    expect(savePortalKey).toHaveBeenCalledWith({ portal: "JSEARCH", field: "key", change: { action: "set", value: "ak_secret" } });
    await waitFor(() => expect(screen.getByLabelText("API key")).toHaveValue(""));
    await userEvent.click(screen.getByRole("button", { name: "Remove saved key" }));
    expect(savePortalKey).toHaveBeenLastCalledWith({ portal: "JSEARCH", field: "key", change: { action: "clear" } });
  });

  it("switches where the JSearch key is from, and where to get one", async () => {
    render(<JobSearchSection admin initial={viewOf({ JSEARCH: { on: true } })} />);
    await userEvent.click(screen.getByRole("radio", { name: "RapidAPI" }));
    expect(savePortalField).toHaveBeenCalledWith({ portal: "JSEARCH", field: "host", value: "rapidapi" });
    expect(await screen.findByRole("link", { name: "JSearch on RapidAPI" })).toHaveAttribute("href", "https://rapidapi.com/letscrape-6bRBa3QguO5/api/jsearch");
  });

  it("asks Adzuna for an app ID and key, saving the ID when you leave it", async () => {
    render(<JobSearchSection admin initial={viewOf({ ADZUNA: { on: true } })} />);
    await userEvent.type(screen.getByLabelText("App ID"), "app-1");
    await userEvent.tab();
    expect(savePortalField).toHaveBeenCalledWith({ portal: "ADZUNA", field: "appId", value: "app-1" });
    expect(screen.getByLabelText("App key")).toBeInTheDocument();
  });

  it("takes a list one a line for a portal that asks once for each entry, saving it when you leave it (E23)", async () => {
    const boards: PortalView = { ...portalView("FREEHIRE"), id: "SAMPLE_BOARDS", name: "Sample Boards", on: true, fields: [{ name: "boards", label: "Boards", type: "list", value: "", max: 25, help: "A board's name or link." }] };
    render(<JobSearchSection admin initial={{ portals: [boards] }} />);
    const field = screen.getByLabelText("Boards");
    expect(field.tagName).toBe("TEXTAREA");
    expect(screen.getByText("A board's name or link. One a line, up to 25.")).toBeInTheDocument();
    await userEvent.type(field, "acme{enter}globex");
    await userEvent.tab();
    expect(savePortalField).toHaveBeenCalledWith({ portal: "SAMPLE_BOARDS", field: "boards", value: "acme\nglobex" });
  });

  it("shows a key that can't be read", () => {
    render(<JobSearchSection admin initial={viewOf({ ADZUNA: { on: true, keyState: "unreadable" } })} />);
    expect(screen.getByText("Your saved key can't be read. Please enter it again.")).toBeInTheDocument();
  });

  it("tests one portal and says how it went", async () => {
    render(<JobSearchSection admin initial={viewOf({ JSEARCH: { on: true, keyState: "set" }, FREEHIRE: { on: true } })} />);
    expect(screen.getByText(/a test uses one search from your plan/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Test connection to JSearch" }));
    expect(testPortal).toHaveBeenCalledWith({ portal: "JSEARCH" });
    expect(await screen.findByText("Connected · JSearch answered in 0.8 s")).toBeInTheDocument();

    vi.mocked(testPortal).mockResolvedValue({ ok: true, data: { connected: false, message: "FreeHire isn't answering right now. Try again in a minute." } });
    await userEvent.click(screen.getByRole("button", { name: "Test connection to FreeHire" }));
    expect(await screen.findByText("FreeHire isn't answering right now. Try again in a minute.")).toBeInTheDocument();
    // Each portal says how its own test went.
    expect(screen.getByText("Connected · JSearch answered in 0.8 s")).toBeInTheDocument();
  });

  it("says when untouched postings move to the Archive, and saves a change (E22-7)", async () => {
    vi.mocked(updateSettings).mockResolvedValue({ ok: true, data: null });
    render(<JobSearchSection admin initial={viewOf()} archiveDays={30} />);
    const days = screen.getByRole("combobox", { name: "Move untouched postings to the archive after" });
    expect(days).toHaveValue("30");
    expect([...days.querySelectorAll("option")].map((option) => option.textContent)).toEqual(["14 days", "30 days", "60 days", "90 days"]);
    await userEvent.selectOptions(days, "90");
    expect(updateSettings).toHaveBeenCalledWith({ archiveAfterDays: 90 });
    expect(days).toHaveValue("90");
  });
});
