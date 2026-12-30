import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { toast } from "@/components/toast";
import { DEFAULT_FOLLOW_UP_TEMPLATE } from "@/lib/follow-up-template";
import { DEFAULT_LETTER_TEMPLATE } from "@/lib/letter-template";

import { addDocumentLanguage, updateSettings } from "./actions";
import { DocumentsSection, type DocumentSettings } from "./documents-section";

vi.mock("./actions", () => ({
  updateSettings: vi.fn(async () => ({ ok: true, data: null })),
  addDocumentLanguage: vi.fn(async ({ name }: { name: string }) => ({ ok: true, data: { language: name, added: true } })),
}));
vi.mock("@/components/toast", () => ({ toast: vi.fn(), toastResult: (result: unknown) => result }));

const initial: DocumentSettings = {
  letterTemplate: null,
  followUpTemplate: null,
  writingVoice: null,
  documentsToWrite: "both",
  paper: "A4",
  dateFormat: "DAY_MONTH_YEAR",
  defaultTone: "WARM",
  docLanguage: null,
  customLanguages: ["Farsi"],
  fileNamePattern: "{name} – {company} – {doc}",
  includeRefs: false,
};
const preview = { name: "Jane Doe", company: "Ledgerly", role: "Senior Product Designer" };
const open = () => render(<DocumentsSection initial={initial} preview={preview} />);

beforeEach(() => {
  vi.mocked(updateSettings).mockClear();
  vi.mocked(addDocumentLanguage).mockClear();
  vi.mocked(toast).mockClear();
});

describe("the cover letter template (hunt)", () => {
  it("is where Get started sends you: it starts from the default, names its blanks and saves the user's own", async () => {
    const user = userEvent.setup();
    open();
    const box = screen.getByLabelText("Cover letter template");
    expect(box).toHaveValue(DEFAULT_LETTER_TEMPLATE);
    expect(box).toHaveAccessibleDescription(/without an AI provider.*\{company\}, \{role\}, \{name\}, \{summary\}, \{experience\}, \{skills\}/);
    expect(screen.queryByRole("button", { name: "Back to the default letter" })).not.toBeInTheDocument();

    await user.clear(box);
    await user.type(box, "Dear {{company}, I'd like the {{role} role.");
    await user.tab();
    expect(updateSettings).toHaveBeenLastCalledWith({ letterTemplate: "Dear {company}, I'd like the {role} role." });

    // The default isn't kept as the user's own.
    await user.click(screen.getByRole("button", { name: "Back to the default letter" }));
    expect(box).toHaveValue(DEFAULT_LETTER_TEMPLATE);
    await user.click(box);
    await user.tab();
    expect(updateSettings).toHaveBeenLastCalledWith({ letterTemplate: null });
  });

  it("shows the user's own template when there is one", () => {
    render(<DocumentsSection initial={{ ...initial, letterTemplate: "Dear {company}," }} preview={preview} />);
    expect(screen.getByLabelText("Cover letter template")).toHaveValue("Dear {company},");
  });
});

describe("the follow-up message (hunt)", () => {
  it("starts from the default, names its blanks, and saves the user's own as it's typed", async () => {
    const user = userEvent.setup();
    open();
    const box = screen.getByLabelText("Follow-up message");
    expect(box).toHaveValue(DEFAULT_FOLLOW_UP_TEMPLATE);
    expect(box).toHaveAccessibleDescription(/fills in the blanks and shows you the draft; you send it yourself.*\{company\}, \{role\}, \{name\}, \{date\}/);
    expect(screen.queryByRole("button", { name: "Back to the default" })).not.toBeInTheDocument();

    await user.clear(box);
    await user.type(box, "Any news on {{role}?");
    await user.tab();
    expect(updateSettings).toHaveBeenLastCalledWith({ followUpTemplate: "Any news on {role}?" });

    // The default isn't kept as the user's own.
    await user.click(screen.getByRole("button", { name: "Back to the default" }));
    expect(box).toHaveValue(DEFAULT_FOLLOW_UP_TEMPLATE);
    await user.click(box);
    await user.tab();
    expect(updateSettings).toHaveBeenLastCalledWith({ followUpTemplate: null });
  });

  it("shows the user's own template when there is one", () => {
    render(<DocumentsSection initial={{ ...initial, followUpTemplate: "Hello {name}" }} preview={preview} />);
    expect(screen.getByLabelText("Follow-up message")).toHaveValue("Hello {name}");
    expect(screen.getByRole("button", { name: "Back to the default" })).toBeInTheDocument();
  });
});

describe("Documents settings (E10-3)", () => {
  it("has the defaults for every new application", () => {
    open();
    expect(screen.getByRole("heading", { name: "Documents" })).toBeInTheDocument();
    expect(screen.getByText("Defaults for every new application. You can still change them per job.")).toBeInTheDocument();
    expect(screen.getByLabelText("Paper size")).toHaveDisplayValue("A4");
    expect(screen.getByLabelText("Date format")).toHaveDisplayValue("27 September 2026");
    expect(screen.getByLabelText("Cover letter tone")).toHaveDisplayValue("Warm");
    expect(screen.getByRole("switch", { name: "Include references" })).toHaveAttribute("aria-checked", "false");
    expect(screen.getByLabelText("Documents to write")).toHaveDisplayValue("Resume and cover letter");
  });

  it("offers the posting's language, the 23 built-in ones and the user's own", () => {
    open();
    const options = [...(screen.getByLabelText("Write documents in") as HTMLSelectElement).options].map((option) => option.text);
    expect(options[0]).toBe("The posting's language");
    expect(options).toHaveLength(1 + 23 + 1 + 1);
    expect(options.slice(-2)).toEqual(["Farsi", "Other language…"]);
  });

  it("saves each choice at once", async () => {
    const user = userEvent.setup();
    open();
    await user.selectOptions(screen.getByLabelText("Paper size"), "LETTER");
    expect(updateSettings).toHaveBeenLastCalledWith({ paper: "LETTER" });
    await user.selectOptions(screen.getByLabelText("Write documents in"), "Dutch");
    expect(updateSettings).toHaveBeenLastCalledWith({ docLanguage: "Dutch" });
    await user.selectOptions(screen.getByLabelText("Write documents in"), "The posting's language");
    expect(updateSettings).toHaveBeenLastCalledWith({ docLanguage: null });
    await user.click(screen.getByRole("switch", { name: "Include references" }));
    expect(updateSettings).toHaveBeenLastCalledWith({ includeRefs: true });
  });

  it("chooses which documents New application writes (#367)", async () => {
    const user = userEvent.setup();
    open();
    const select = screen.getByLabelText("Documents to write") as HTMLSelectElement;
    expect([...select.options].map((option) => option.text)).toEqual(["Resume and cover letter", "Resume only", "Cover letter only"]);
    await user.selectOptions(select, "Resume only");
    expect(updateSettings).toHaveBeenLastCalledWith({ documentsToWrite: "resume" });
  });

  it("adds another language", async () => {
    const user = userEvent.setup();
    open();
    await user.selectOptions(screen.getByLabelText("Write documents in"), "Other language…");
    const box = screen.getByRole("textbox", { name: "Other language" });
    expect(box).toHaveAttribute("placeholder", "e.g. Persian");
    await user.type(box, "Hebrew{Enter}");
    expect(addDocumentLanguage).toHaveBeenCalledWith({ name: "Hebrew" });
    expect(toast).toHaveBeenCalledWith("Added Hebrew. Output quality depends on how well your model knows it.");
    expect(screen.getByLabelText("Write documents in")).toHaveDisplayValue("Hebrew");
  });

  it("picks a language that's already there without a toast", async () => {
    const user = userEvent.setup();
    vi.mocked(addDocumentLanguage).mockResolvedValueOnce({ ok: true, data: { language: "Dutch", added: false } });
    open();
    await user.selectOptions(screen.getByLabelText("Write documents in"), "Other language…");
    await user.type(screen.getByRole("textbox", { name: "Other language" }), "dutch");
    await user.click(screen.getByRole("button", { name: "Add" }));
    expect(screen.getByLabelText("Write documents in")).toHaveDisplayValue("Dutch");
    expect(toast).not.toHaveBeenCalled();
  });

  it("inserts file name tokens at the cursor and previews the name", async () => {
    const user = userEvent.setup();
    open();
    expect(screen.getByRole("status")).toHaveTextContent("Jane Doe – Ledgerly – Resume.pdf");
    const input = screen.getByLabelText("PDF file name") as HTMLInputElement;
    input.setSelectionRange(0, 0);
    await user.click(screen.getByRole("button", { name: "{date} Download date" }));
    expect(input).toHaveValue("{date}{name} – {company} – {doc}");
    expect(screen.getByRole("status").textContent).toMatch(/^\d{4}-\d{2}-\d{2}Jane Doe – Ledgerly – Resume\.pdf$/);
  });
});
