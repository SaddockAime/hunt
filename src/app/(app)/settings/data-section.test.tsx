import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { toast } from "@/components/toast";

import { deleteEverything, deleteMyAccount, startZippingPdfs, updateSettings } from "./actions";
import { DataSection } from "./data-section";

vi.mock("@/components/toast", () => ({ toast: vi.fn(), toastResult: (result: unknown) => result }));
vi.mock("./actions", () => ({
  startZippingPdfs: vi.fn(async () => ({ ok: true, data: { jobId: "zip-1", documents: 12 } })),
  updateSettings: vi.fn(async () => ({ ok: true, data: null })),
  deleteEverything: vi.fn(async () => undefined),
  deleteMyAccount: vi.fn(async () => undefined),
}));
const router = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
const jobs = vi.hoisted(() => ({ report: undefined as undefined | ((job: unknown) => void) }));
vi.mock("@/hooks/use-job", async () => {
  const { useEffect, useState } = await import("react");
  return {
    useJob: (id: string | null, _revision: number, onChange?: (job: unknown) => void) => {
      const [job, setJob] = useState<unknown>(null);
      useEffect(() => {
        if (id)
          jobs.report = (next) => {
            setJob(next);
            onChange?.(next);
          };
      });
      return id ? job : null;
    },
  };
});

describe("Your data (E10-4)", () => {
  it("exports everything, the API key only when ticked", async () => {
    const user = userEvent.setup();
    render(<DataSection jobRetentionHours={24} hasApiKey exportName="dossier-export-2026-09-28.json" />);
    expect(screen.getByRole("heading", { name: "Export everything" })).toBeInTheDocument();
    const exportLink = screen.getByRole("link", { name: "Export" });
    expect(exportLink).toHaveAttribute("href", "/api/export");

    await user.click(screen.getByRole("checkbox", { name: "Include my API keys" }));
    expect(exportLink).toHaveAttribute("href", "/api/export?apiKey=1");
    expect(screen.getByRole("checkbox")).toHaveAccessibleDescription(/in plain text/);
  });

  it("doesn't offer the API key without one", () => {
    render(<DataSection jobRetentionHours={24} hasApiKey={false} exportName="dossier-export-2026-09-28.json" />);
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
  });
});

describe("Download all PDFs (E10-5)", () => {
  it("zips in the background, then offers the zip", async () => {
    const user = userEvent.setup();
    render(<DataSection jobRetentionHours={24} hasApiKey={false} exportName="x.json" />);
    await user.click(screen.getByRole("button", { name: "Download" }));
    expect(startZippingPdfs).toHaveBeenCalledWith({});
    expect(toast).toHaveBeenCalledWith("Zipping 12 documents. This takes a moment.");

    act(() => jobs.report?.({ id: "zip-1", type: "zip-pdfs", status: "RUNNING", step: "Rendered 3 of 12", error: null, result: null }));
    expect(screen.getByRole("button", { name: "Zipping…" })).toHaveAttribute("aria-disabled", "true");
    expect(screen.getByRole("status")).toHaveTextContent("Rendered 3 of 12…");

    const result = { file: "f.zip", fileName: "dossier-pdfs-2026-09-28.zip", documents: 12 };
    act(() => jobs.report?.({ id: "zip-1", type: "zip-pdfs", status: "DONE", step: null, error: null, result }));
    expect(screen.getByRole("link", { name: "Download dossier-pdfs-2026-09-28.zip" })).toHaveAttribute("href", "/api/downloads/zip-1");
    expect(toast).toHaveBeenLastCalledWith("dossier-pdfs-2026-09-28.zip is ready.", { action: expect.objectContaining({ label: "Download" }) });
  });

  it("says so when there's nothing to zip", async () => {
    const user = userEvent.setup();
    vi.mocked(startZippingPdfs).mockResolvedValueOnce({ ok: false, error: "There are no tailored documents to download yet." });
    render(<DataSection jobRetentionHours={24} hasApiKey={false} exportName="x.json" />);
    await user.click(screen.getByRole("button", { name: "Download" }));
    expect(toast).toHaveBeenLastCalledWith("There are no tailored documents to download yet.", { error: true });
  });
});

describe("Import (E10-6)", () => {
  const summary = { applications: 8, roles: 3, skills: 12, themes: 1, notes: 0 };
  const file = new File(["{}"], "dossier-export-2026-09-27.json", { type: "application/json" });

  it("says what the file replaces, then imports", async () => {
    const user = userEvent.setup();
    const fetch = vi.fn(async (url: string) =>
      url.endsWith("?preview=1")
        ? Response.json({ incoming: summary, current: { ...summary, applications: 10, themes: 0 }, exportedAt: "2026-09-27T10:00:00Z" })
        : Response.json({ incoming: summary }),
    );
    vi.stubGlobal("fetch", fetch);
    try {
      const { container } = render(<DataSection jobRetentionHours={24} hasApiKey={false} exportName="x.json" />);
      expect(screen.getByRole("button", { name: "Choose file" })).toBeInTheDocument();
      await user.upload(container.querySelector("input[type=file]")!, file);

      const dialog = await screen.findByRole("alertdialog", { name: "Replace everything with this export?" });
      expect(dialog).toHaveTextContent(
        "The file, exported 27 September 2026, has 8 applications, 3 roles, 12 skills and 1 custom theme. It replaces your profile, settings and 10 applications, 3 roles and 12 skills. Export first if you might want them back.",
      );
      await user.click(screen.getByRole("button", { name: "Import and replace" }));
      expect(fetch).toHaveBeenLastCalledWith("/api/import", expect.objectContaining({ method: "POST", body: file }));
      expect(toast).toHaveBeenLastCalledWith("Imported.");
      expect(router.refresh).toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("shows why a file can't be imported", async () => {
    const user = userEvent.setup();
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ error: "That file isn't a hunt export." }, { status: 400 })));
    try {
      const { container } = render(<DataSection jobRetentionHours={24} hasApiKey={false} exportName="x.json" />);
      await user.upload(container.querySelector("input[type=file]")!, file);
      expect(toast).toHaveBeenLastCalledWith("That file isn't a hunt export.");
      expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("refuses a file over the size limit without sending it", async () => {
    const user = userEvent.setup();
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    try {
      const { container } = render(<DataSection jobRetentionHours={24} hasApiKey={false} exportName="x.json" />);
      const big = new File(["x"], "big.json", { type: "application/json" });
      Object.defineProperty(big, "size", { value: 11 * 1024 * 1024 });
      await user.upload(container.querySelector("input[type=file]")!, big);
      expect(fetch).not.toHaveBeenCalled();
      expect(toast).toHaveBeenLastCalledWith(expect.stringMatching(/^That file is over 10 MB/));
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe("Keep task data for", () => {
  it("says what it keeps, and changes how long", async () => {
    const user = userEvent.setup();
    render(<DataSection jobRetentionHours={24} hasApiKey={false} exportName="x.json" />);
    const select = screen.getByRole("combobox", { name: "Keep task data for" });
    expect(select).toHaveDisplayValue("24 hours");
    expect(screen.getByText(/your resume's text, drafts you didn't turn into an application/)).toBeInTheDocument();
    await user.selectOptions(select, "1 hour");
    expect(updateSettings).toHaveBeenCalledWith({ jobRetentionHours: 1 });
    expect(select).toHaveDisplayValue("1 hour");
  });

  it("goes back when the change isn't saved", async () => {
    const user = userEvent.setup();
    vi.mocked(updateSettings).mockResolvedValueOnce({ ok: false, error: "You seem to be offline." });
    render(<DataSection jobRetentionHours={24} hasApiKey={false} exportName="x.json" />);
    await user.selectOptions(screen.getByRole("combobox", { name: "Keep task data for" }), "7 days");
    expect(toast).toHaveBeenCalledWith("You seem to be offline.");
    expect(screen.getByRole("combobox", { name: "Keep task data for" })).toHaveDisplayValue("24 hours");
  });
});

describe("Delete everything (E10-8)", () => {
  const open = async (user: ReturnType<typeof userEvent.setup>) => {
    render(<DataSection jobRetentionHours={24} hasApiKey={false} exportName="x.json" />);
    const zone = screen.getByRole("region", { name: "Delete everything" });
    expect(zone).toHaveTextContent(/your settings from this server\. This can't be undone, so export first/);
    await user.click(screen.getByRole("button", { name: "Delete everything…" }));
    return screen.getByRole("textbox", { name: "Type DELETE to confirm" });
  };

  it("asks for DELETE, exactly", async () => {
    const user = userEvent.setup();
    const box = await open(user);
    expect(box).toHaveFocus();
    await user.type(box, "delete");
    expect(screen.getByRole("button", { name: "Delete for good" })).toHaveAttribute("aria-disabled", "true");
    await user.click(screen.getByRole("button", { name: "Delete for good" }));
    expect(toast).toHaveBeenLastCalledWith("Type DELETE in capitals to confirm.");
    expect(deleteEverything).not.toHaveBeenCalled();
  });

  it("deletes once DELETE is typed", async () => {
    const user = userEvent.setup();
    const box = await open(user);
    await user.type(box, "DELETE");
    expect(screen.getByRole("button", { name: "Delete for good" })).not.toHaveAttribute("aria-disabled");
    await user.click(screen.getByRole("button", { name: "Delete for good" }));
    expect(deleteEverything).toHaveBeenCalledWith({ confirm: "DELETE" });
  });

  it("cancels", async () => {
    const user = userEvent.setup();
    await open(user);
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("textbox", { name: "Type DELETE to confirm" })).not.toBeInTheDocument();
  });
});

describe("Delete my account (hunt)", () => {
  it("asks for the password, and says why when it's refused", async () => {
    const user = userEvent.setup();
    vi.mocked(deleteMyAccount).mockResolvedValueOnce({ ok: false, error: "That password isn't right." });
    render(<DataSection jobRetentionHours={24} hasApiKey={false} exportName="x.json" />);
    const remove = screen.getByRole("button", { name: "Delete my account" });
    expect(remove).toBeDisabled();
    await user.type(screen.getByLabelText("Your password"), "correct horse");
    await user.click(remove);
    expect(deleteMyAccount).toHaveBeenCalledWith({ password: "correct horse" });
    expect(toast).toHaveBeenLastCalledWith("That password isn't right.", { error: true });
  });
});
