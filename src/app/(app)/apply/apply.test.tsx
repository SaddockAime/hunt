import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ComponentProps } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { archiveApplication } from "@/components/application-lifecycle";
import { changeStatus } from "@/components/change-status";
import type { ApplyItem, ApplyQueue } from "@/lib/apply-queue";
import { copyText } from "@/lib/copy-text";
import type { Basics } from "@/lib/profile";

import { approveAgentDraft } from "../agent/actions";
import { ApplyScreen } from "./apply-screen";
import { ApplySession, recordedLine } from "./apply-session";

const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router, usePathname: () => "/apply" }));
vi.mock("next/link", () => ({ default: ({ href, ...props }: ComponentProps<"a">) => <a href={href} {...props} /> }));
vi.mock("@/components/change-status", () => ({ changeStatus: vi.fn(async () => true) }));
vi.mock("@/components/application-lifecycle", () => ({ archiveApplication: vi.fn(async () => true) }));
vi.mock("@/components/toast", () => ({ toast: vi.fn(), toastResult: (result: { ok: boolean }) => result }));
vi.mock("@/lib/copy-text", () => ({ copyText: vi.fn(async () => true) }));
vi.mock("@/lib/safety/actions", () => ({ checkEmployerNow: vi.fn() }));
vi.mock("../agent/actions", () => ({ approveAgentDraft: vi.fn(async () => ({ ok: true, data: { applicationId: "agent-app" } })) }));
vi.mock("../applications/[id]/actions", () => ({ savePostingLink: vi.fn(), setInterviewDate: vi.fn() }));

const basics = { name: "Jane Doe", email: "jane@example.com", phone: "", city: "Kigali", country: "Rwanda", linkedin: "", website: "", headline: "Designer", summary: "", showAge: false } as unknown as Basics;

const item = (id: string, extra: Partial<ApplyItem> = {}): ApplyItem => ({
  id,
  company: "Ledgerly",
  role: "Senior Product Designer",
  location: "Amsterdam",
  deadline: "Apply by Thu 15 Oct · 18 days",
  deadlineSoon: false,
  postingUrl: "https://ledgerly.example/jobs/1",
  description: "",
  hasResume: true,
  hasLetter: true,
  letter: "Dear Ledgerly team,\n\nHello.\n\nWarm regards,\nJane Doe",
  fit: { hit: 5, total: 7 },
  safety: null,
  employer: null,
  basics,
  approvedOn: null,
  ...extra,
});

const scam = { verdict: "scam" as const, flags: [{ code: "fee", level: "danger" as const, text: "Asks you to pay", quote: "registration fee" }] } as unknown as NonNullable<ApplyItem["safety"]>;

beforeEach(() => {
  vi.mocked(changeStatus).mockClear();
  vi.mocked(archiveApplication).mockClear();
  vi.mocked(approveAgentDraft).mockClear();
  vi.mocked(copyText).mockClear();
  router.refresh.mockClear();
});

describe("the apply session (hunt)", () => {
  const items = [item("a"), item("b", { company: "Kestrel Maps", role: "Mobile Designer", fit: null, deadline: null, hasLetter: false, letter: "" }), item("c", { company: "Oaken", role: "Researcher" })];

  it("says in words that hunt sends nothing", () => {
    render(<ApplySession items={items} onClose={vi.fn()} />);
    const dialog = screen.getByRole("dialog", { name: "Apply" });
    expect(within(dialog).getByText(/hunt never sends anything: “I applied” only records what you did/)).toBeInTheDocument();
    expect(within(dialog).getByText("1 of 3")).toBeInTheDocument();
    expect(recordedLine("Ledgerly", "EMAIL")).toBe("Recorded: you sent this to Ledgerly yourself by email. hunt sent nothing.");
    expect(recordedLine("", undefined)).toBe("Recorded: you sent this to the employer yourself. hunt sent nothing.");
  });

  it("shows one application with what's needed to apply: the posting, the PDFs and what forms ask for", async () => {
    const user = userEvent.setup();
    render(<ApplySession items={items} onClose={vi.fn()} />);
    const card = screen.getByRole("article", { name: "Ledgerly, Senior Product Designer" });
    expect(within(card).getByText(/5 of 7 requirements covered/)).toBeInTheDocument();
    expect(within(card).getByText("Apply by Thu 15 Oct · 18 days")).toBeInTheDocument();
    expect(within(card).getByRole("link", { name: /Open the posting on ledgerly\.example/ })).toHaveAttribute("href", "https://ledgerly.example/jobs/1");
    expect(within(card).getByRole("link", { name: /Resume PDF/ })).toHaveAttribute("href", "/api/pdf?doc=resume&application=a");
    expect(within(card).getByRole("button", { name: "Copy Email" })).toBeInTheDocument();
    // The session has its own "I applied": Ready to send's own last step isn't repeated.
    expect(within(card).queryByRole("button", { name: "Mark as sent" })).not.toBeInTheDocument();

    await user.click(within(card).getByRole("button", { name: "Copy Cover letter" }));
    expect(copyText).toHaveBeenCalledWith("Dear Ledgerly team,\n\nHello.\n\nWarm regards,\nJane Doe");
    expect(within(card).getByRole("link", { name: "Open the application" })).toHaveAttribute("href", "/applications/a");
  });

  it("records “I applied” as the user's own send, with how, then moves on", async () => {
    const user = userEvent.setup();
    render(<ApplySession items={items} onClose={vi.fn()} />);
    await user.click(screen.getByRole("button", { name: "I applied" }));
    await user.click(screen.getByRole("menuitem", { name: "On their site or a job portal" }));

    expect(changeStatus).toHaveBeenCalledWith("a", "SENT", "PORTAL");
    expect(await screen.findByRole("article", { name: "Kestrel Maps, Mobile Designer" })).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Recorded: you sent this to Ledgerly yourself on their site or a job portal. hunt sent nothing.");
    expect(screen.getByText("2 of 3")).toBeInTheDocument();
    expect(screen.getByText("Requirements not checked")).toBeInTheDocument();
  });

  it("stays on the application when recording it failed", async () => {
    vi.mocked(changeStatus).mockResolvedValueOnce(false);
    const user = userEvent.setup();
    render(<ApplySession items={items} onClose={vi.fn()} />);
    await user.click(screen.getByRole("button", { name: "I applied" }));
    await user.click(screen.getByRole("menuitem", { name: "Just mark it as sent" }));
    expect(changeStatus).toHaveBeenCalledWith("a", "SENT");
    expect(screen.getByRole("article", { name: "Ledgerly, Senior Product Designer" })).toBeInTheDocument();
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("asks first when the posting looks like a scam, and notes that the user went ahead", async () => {
    const user = userEvent.setup();
    render(<ApplySession items={[item("a", { safety: scam, description: "Pay a registration fee." })]} onClose={vi.fn()} />);
    expect(screen.getByRole("region", { name: "Safety check" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "I applied" }));
    await user.click(screen.getByRole("menuitem", { name: "By email" }));
    expect(changeStatus).not.toHaveBeenCalled();
    await user.click(within(screen.getByRole("alertdialog", { name: "This posting looks like a scam" })).getByRole("button", { name: "I've checked, mark as sent" }));
    expect(changeStatus).toHaveBeenCalledWith("a", "SENT", "EMAIL", { acknowledgedScam: true });
  });

  it("leaves one for later with L, archives one the user won't apply to, and sums up at the end", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(<ApplySession items={items} start={1} onClose={onClose} />);
    expect(screen.getByText("2 of 3")).toBeInTheDocument();
    await user.keyboard("l");
    expect(screen.getByRole("article", { name: "Oaken, Researcher" })).toBeInTheDocument();
    expect(changeStatus).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "Won't apply" }));
    expect(archiveApplication).toHaveBeenCalledWith("c", true);
    expect(await screen.findByText("That's all of them. 0 sent by you, 1 left for later, 1 archived.")).toBeInTheDocument();
    expect(screen.getByText("Done")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Close" }));
    expect(onClose).toHaveBeenCalled();
  });

  it("opens the posting with O", async () => {
    const opened = vi.spyOn(window, "open").mockReturnValue(null);
    const user = userEvent.setup();
    render(<ApplySession items={items} onClose={vi.fn()} />);
    await user.keyboard("o");
    expect(opened).toHaveBeenCalledWith("https://ledgerly.example/jobs/1", "_blank", "noopener,noreferrer");
    opened.mockRestore();
  });
});

describe("To apply (hunt)", () => {
  const queue: ApplyQueue = {
    ready: [item("a", { deadlineSoon: true, approvedOn: "3 Oct" }), item("b", { company: "Kestrel Maps", role: "Mobile Designer", deadline: null, fit: null, safety: scam })],
    waiting: [{ candidateId: "cand-1", applicationId: "agent-app", company: "Northwind", role: "Data Analyst", safety: null, draftedOn: "1 Oct" }],
    unwritten: 2,
  };

  it("lists the drafts ready to go out, the job agent's waiting for a yes, and says who sends", () => {
    render(<ApplyScreen queue={queue} />);
    expect(screen.getByRole("heading", { level: 1, name: "To apply" })).toBeInTheDocument();
    expect(screen.getByText(/hunt never sends an application for you/)).toBeInTheDocument();

    const ready = screen.getByRole("region", { name: "Ready to apply" });
    const [first, second] = within(ready).getAllByRole("listitem");
    expect(first).toHaveTextContent("Ledgerly · Senior Product Designer");
    expect(within(first).getByText("Apply by Thu 15 Oct · 18 days")).toHaveClass("text-warning");
    expect(first).toHaveTextContent("5 of 7 covered");
    expect(first).toHaveTextContent("Approved 3 Oct");
    expect(second).toHaveTextContent("No closing date");
    expect(second).toHaveTextContent("Likely a scam");
    expect(within(first).getByRole("link", { name: "Open Ledgerly, Senior Product Designer" })).toHaveAttribute("href", "/applications/a");
    expect(within(ready).getByText(/2 more drafts have no resume or cover letter yet/)).toBeInTheDocument();
    expect(within(ready).getByRole("link", { name: "See your drafts" })).toHaveAttribute("href", "/applications?status=draft");

    const waiting = screen.getByRole("region", { name: "Waiting for your yes" });
    expect(within(waiting).getByText(/approving sends nothing/)).toBeInTheDocument();
    expect(within(waiting).getByRole("link", { name: "Review Northwind, Data Analyst" })).toHaveAttribute("href", "/applications/agent-app");
  });

  it("approves a job agent draft on the user's click", async () => {
    const user = userEvent.setup();
    render(<ApplyScreen queue={queue} />);
    await user.click(screen.getByRole("button", { name: "Approve Northwind, Data Analyst" }));
    expect(approveAgentDraft).toHaveBeenCalledWith({ candidateId: "cand-1" });
    expect(router.refresh).toHaveBeenCalled();
  });

  it("starts the session from the top, or from the row picked, and refreshes when it's closed", async () => {
    const user = userEvent.setup();
    render(<ApplyScreen queue={queue} />);
    await user.click(screen.getByRole("button", { name: "Apply to Kestrel Maps, Mobile Designer" }));
    const dialog = screen.getByRole("dialog", { name: "Apply" });
    expect(within(dialog).getByText("2 of 2")).toBeInTheDocument();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(router.refresh).toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "Start applying" }));
    expect(within(screen.getByRole("dialog", { name: "Apply" })).getByText("1 of 2")).toBeInTheDocument();
  });

  it("says where to find work when nothing waits", async () => {
    const user = userEvent.setup();
    render(<ApplyScreen queue={{ ready: [], waiting: [], unwritten: 0 }} />);
    expect(screen.getByText(/Nothing is waiting to go out/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Positions" })).toHaveAttribute("href", "/jobs");
    expect(screen.queryByRole("region", { name: "Waiting for your yes" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Start applying" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});
