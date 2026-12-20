import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { deleteApplication } from "@/lib/application-actions";

import { fetchPostingText } from "../new/actions";
import { duplicateSet, startDocumentSet, startDocumentSetWithoutAi } from "./actions";
import { DocumentsScreen } from "./documents-screen";

vi.mock("./actions", () => ({
  startDocumentSet: vi.fn(async () => ({ ok: true, data: "set-9" })),
  startDocumentSetWithoutAi: vi.fn(async () => ({ ok: true, data: "set-10" })),
  duplicateSet: vi.fn(async () => ({ ok: true, data: "set-copy" })),
  turnIntoApplication: vi.fn(),
}));
vi.mock("../new/actions", () => ({
  fetchPostingText: vi.fn(async () => ({ ok: true, data: { text: "Zebra Trust is hiring a programme officer.", url: "https://zebra.example/jobs/1", doubtful: false, applyUrl: "" } })),
}));
vi.mock("@/lib/application-actions", () => ({ deleteApplication: vi.fn(async () => ({ ok: true, data: null })) }));
vi.mock("@/components/toast", () => ({ toast: vi.fn(), toastResult: (result: unknown) => result }));
const router = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router, usePathname: () => "/documents" }));

const SETS = [
  { id: "set-1", title: "Programme officer · Zebra Trust", role: "Programme officer", company: "Zebra Trust", profile: "", language: "English", resume: true, letter: true, writing: false, updatedAt: new Date().toISOString() },
  { id: "set-2", title: "Data analyst", role: "Data analyst", company: "", profile: "Backend", language: "French", resume: true, letter: false, writing: true, updatedAt: new Date().toISOString() },
];

const props = {
  sets: [],
  profiles: [
    { id: "p1", name: "Product" },
    { id: "p2", name: "Backend" },
  ],
  defaultProfileId: "p1",
  defaultTone: "WARM" as const,
  defaultWrite: "both" as const,
  docLanguage: null,
  template: "I'm applying for the {role} role at {company}.",
  aiReady: true,
};

beforeEach(() => {
  vi.mocked(startDocumentSet).mockClear();
  vi.mocked(startDocumentSetWithoutAi).mockClear();
  vi.mocked(duplicateSet).mockClear();
  vi.mocked(deleteApplication).mockClear();
  vi.mocked(fetchPostingText).mockClear();
  router.push.mockClear();
  router.refresh.mockClear();
});

describe("Documents", () => {
  it("opens the form when there are no sets, and won't start without a role or a description", async () => {
    const user = userEvent.setup();
    render(<DocumentsScreen {...props} />);
    expect(screen.getByRole("heading", { level: 2, name: "Make a set" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Saved sets" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Write resume and letter" }));
    expect(startDocumentSet).not.toHaveBeenCalled();
  });

  it("writes a set for a role, from the chosen profile, and opens it", async () => {
    const user = userEvent.setup();
    render(<DocumentsScreen {...props} />);
    await user.type(screen.getByLabelText("What kind of role?"), "Programme officer");
    await user.selectOptions(screen.getByLabelText("Write from"), "p2");
    await user.click(screen.getByRole("radio", { name: "Formal" }));
    await user.type(screen.getByRole("textbox", { name: "Anything I should know?" }), "I speak Kinyarwanda.");
    await user.click(screen.getByRole("button", { name: "Write resume and letter" }));

    expect(startDocumentSet).toHaveBeenCalledWith({
      profileId: "p2",
      role: "Programme officer",
      company: "",
      description: "",
      link: "",
      tone: "FORMAL",
      language: "",
      note: "I speak Kinyarwanda.",
      write: "both",
    });
    await waitFor(() => expect(router.push).toHaveBeenCalledWith("/documents/set-9"));
  });

  it("brings a description in from a link, for the user to check", async () => {
    const user = userEvent.setup();
    render(<DocumentsScreen {...props} />);
    await user.type(screen.getByRole("textbox", { name: "Link to the description" }), "zebra.example/jobs/1");
    await user.click(screen.getByRole("button", { name: "Fetch" }));
    expect(fetchPostingText).toHaveBeenCalledWith({ link: "zebra.example/jobs/1" });
    await waitFor(() => expect(screen.getByRole("textbox", { name: "Description of the role" })).toHaveValue("Zebra Trust is hiring a programme officer."));
    // A description alone is enough to start from.
    await user.click(screen.getByRole("button", { name: "Write resume and letter" }));
    expect(startDocumentSet).toHaveBeenCalledWith(expect.objectContaining({ description: "Zebra Trust is hiring a programme officer.", link: "https://zebra.example/jobs/1" }));
  });

  it("says why a link couldn't be read", async () => {
    vi.mocked(fetchPostingText).mockResolvedValueOnce({ ok: false, error: "That page asks programs not to read it." } as never);
    const user = userEvent.setup();
    render(<DocumentsScreen {...props} />);
    await user.type(screen.getByRole("textbox", { name: "Link to the description" }), "https://zebra.example/jobs/1");
    await user.click(screen.getByRole("button", { name: "Fetch" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("That page asks programs not to read it. Open the page, copy its text and paste it in the box above.");
  });

  it("without an AI provider, makes the base resume and the letter template, and says so", async () => {
    const user = userEvent.setup();
    render(<DocumentsScreen {...props} aiReady={false} />);
    expect(screen.getByText(/No AI provider is set up/)).toBeInTheDocument();
    expect(screen.queryByRole("radio", { name: "Formal" })).not.toBeInTheDocument();
    await user.type(screen.getByLabelText("What kind of role?"), "Programme officer");
    await user.click(screen.getByRole("button", { name: "Make them without AI" }));
    expect(startDocumentSetWithoutAi).toHaveBeenCalledWith({ profileId: "p1", role: "Programme officer", company: "", description: "", template: props.template });
    expect(startDocumentSet).not.toHaveBeenCalled();
    await waitFor(() => expect(router.push).toHaveBeenCalledWith("/documents/set-10"));
  });

  it("lists the saved sets with what each has, keeps the form behind New set, and opens a copy", async () => {
    const user = userEvent.setup();
    render(<DocumentsScreen {...props} sets={SETS} />);
    expect(screen.queryByRole("heading", { name: "Make a set" })).not.toBeInTheDocument();
    const items = within(screen.getByRole("heading", { name: "Saved sets" }).closest("section")!).getAllByRole("listitem");
    expect(items).toHaveLength(2);
    expect(within(items[0]).getByRole("link", { name: "Programme officer" })).toHaveAttribute("href", "/documents/set-1");
    expect(items[0]).toHaveTextContent("Resume · Cover letter · English");
    expect(items[1]).toHaveTextContent("Writing…");

    await user.click(within(items[0]).getByRole("button", { name: /^Duplicate/ }));
    expect(duplicateSet).toHaveBeenCalledWith({ id: "set-1" });
    await waitFor(() => expect(router.push).toHaveBeenCalledWith("/documents/set-copy"));

    await user.click(screen.getByRole("button", { name: "New set" }));
    expect(screen.getByRole("heading", { name: "Make a set" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("heading", { name: "Make a set" })).not.toBeInTheDocument();
  });

  it("asks before deleting a set", async () => {
    const user = userEvent.setup();
    render(<DocumentsScreen {...props} sets={SETS} />);
    await user.click(screen.getByRole("button", { name: /^Delete Programme officer/ }));
    expect(deleteApplication).not.toHaveBeenCalled();
    await user.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Delete set" }));
    expect(deleteApplication).toHaveBeenCalledWith({ id: "set-1" });
    await waitFor(() => expect(router.refresh).toHaveBeenCalled());
  });
});
