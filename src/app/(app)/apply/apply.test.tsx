import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ComponentProps } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { archiveApplication } from "@/components/application-lifecycle";
import { changeStatus } from "@/components/change-status";
import type { ApplyItem, ApplyQueue } from "@/lib/apply-queue";
import { answerFormQuestions, checkPostingOpen, saveDeadline } from "@/lib/apply-actions";
import { copyText } from "@/lib/copy-text";
import { sendWithGmail } from "@/lib/google/actions";
import type { Basics } from "@/lib/profile";

import { approveAgentDraft } from "../agent/actions";
import { ApplyScreen } from "./apply-screen";
import { ApplySession, recordedLine, sentLine } from "./apply-session";

const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router, usePathname: () => "/apply" }));
vi.mock("next/link", () => ({ default: ({ href, ...props }: ComponentProps<"a">) => <a href={href} {...props} /> }));
vi.mock("@/components/change-status", () => ({ changeStatus: vi.fn(async () => true), toastWithUndo: vi.fn() }));
vi.mock("@/lib/google/actions", () => ({ sendWithGmail: vi.fn(async () => ({ ok: true, toast: "Sent.", data: { eventId: "e1" } })) }));
vi.mock("@/components/application-lifecycle", () => ({ archiveApplication: vi.fn(async () => true) }));
vi.mock("@/components/toast", () => ({ toast: vi.fn(), toastResult: (result: { ok: boolean }) => result }));
vi.mock("@/lib/copy-text", () => ({ copyText: vi.fn(async () => true) }));
vi.mock("@/lib/safety/actions", () => ({ checkEmployerNow: vi.fn() }));
vi.mock("../agent/actions", () => ({ approveAgentDraft: vi.fn(async () => ({ ok: true, data: { applicationId: "agent-app" } })) }));
vi.mock("../applications/[id]/actions", () => ({ savePostingLink: vi.fn(), setInterviewDate: vi.fn(), saveApplyWay: vi.fn(async ({ way }: { way: string }) => ({ ok: true, data: { way } })) }));
vi.mock("@/lib/apply-actions", () => ({
  saveDeadline: vi.fn(async ({ deadline }: { deadline: string }) => ({ ok: true, data: { deadline: deadline || null } })),
  checkPostingOpen: vi.fn(async () => ({ ok: true, data: { state: "open" } })),
  answerFormQuestions: vi.fn(async () => ({ ok: true, data: { answers: [{ question: "Why us?", answer: "Because I build ledgers." }] } })),
}));

const basics = { name: "Jane Doe", email: "jane@example.com", phone: "", city: "Kigali", country: "Rwanda", linkedin: "", website: "", headline: "Designer", summary: "", showAge: false } as unknown as Basics;

const item = (id: string, extra: Partial<ApplyItem> = {}): ApplyItem => ({
  id,
  company: "Ledgerly",
  role: "Senior Product Designer",
  location: "Amsterdam",
  deadline: "Apply by Thu 15 Oct · 18 days",
  deadlineSoon: false,
  deadlineDay: "2026-10-15",
  before: [],
  postingUrl: "https://ledgerly.example/jobs/1",
  apply: { way: "UNKNOWN", email: "", url: extra.postingUrl ?? "https://ledgerly.example/jobs/1", said: false },
  description: "",
  hasResume: true,
  hasLetter: true,
  letter: "Dear Ledgerly team,\n\nHello.\n\nWarm regards,\nJane Doe",
  email: null,
  files: { resume: "Jane Doe – Ledgerly – Resume.pdf", letter: "Jane Doe – Ledgerly – Cover letter.pdf" },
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
  vi.mocked(checkPostingOpen).mockClear();
  vi.mocked(saveDeadline).mockClear();
  vi.mocked(answerFormQuestions).mockClear();
  router.refresh.mockClear();
});

describe("the apply session (hunt)", () => {
  const items = [item("a"), item("b", { company: "Kestrel Maps", role: "Mobile Designer", fit: null, deadline: null, hasLetter: false, letter: "" }), item("c", { company: "Oaken", role: "Researcher" })];

  it("says in words that hunt sends nothing", () => {
    render(<ApplySession items={items} onClose={vi.fn()} />);
    const dialog = screen.getByRole("dialog", { name: "Apply" });
    expect(within(dialog).getByText(/hunt never fills in or sends anything there: “I applied” only records what you did/)).toBeInTheDocument();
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

  it("leads with how the posting asks for applications: an email, the employer's own page, or both when it's unclear (hunt)", async () => {
    const mail = item("m", { company: "Mail Co", apply: { way: "EMAIL", email: "hr@mailco.rw", url: "https://ledgerly.example/jobs/1", said: false } });
    const { unmount } = render(<ApplySession items={[mail]} onClose={vi.fn()} />);
    let card = screen.getByRole("article", { name: /Mail Co/ });
    expect(within(screen.getByRole("dialog", { name: "Apply" })).getByText(/send it from here or from your mail app. Nothing goes out until you press Send/)).toBeInTheDocument();
    expect(within(card).getByText("Send it by email")).toBeInTheDocument();
    expect(within(card).getByText("hr@mailco.rw")).toBeInTheDocument();
    // Not written yet: the Email tab opens in a new tab, so the session keeps its place.
    const write = within(card).getByRole("link", { name: /Write the email/ });
    expect(write).toHaveAttribute("href", "/applications/m?tab=email");
    expect(write).toHaveAttribute("target", "_blank");
    expect(within(card).queryByRole("link", { name: /Open the posting/ })).not.toBeInTheDocument();
    expect(within(card).getByRole("button", { name: "An email" })).toHaveAttribute("aria-pressed", "true");
    unmount();

    const portal = item("p", { company: "Portal Co", apply: { way: "SITE", email: "", url: "https://portalco.example/apply/9", said: true } });
    render(<ApplySession items={[portal]} onClose={vi.fn()} />);
    card = screen.getByRole("article", { name: /Portal Co/ });
    expect(within(card).getByRole("link", { name: /Open the application page on portalco\.example/ })).toHaveAttribute("href", "https://portalco.example/apply/9");
    expect(within(card).getByRole("link", { name: /See the listing on ledgerly\.example/ })).toBeInTheDocument();
    expect(within(card).getByRole("button", { name: "Their site" })).toHaveAttribute("aria-pressed", "true");
  });

  it("sends a written email from the connected mailbox after its confirmation, then moves on and says what went (hunt)", async () => {
    const user = userEvent.setup();
    const mail = item("m", {
      company: "Mail Co",
      apply: { way: "EMAIL", email: "hr@mailco.rw", url: "", said: true },
      email: { to: "hr@mailco.rw", subject: "Application: Designer", body: "Hello,\n\nPlease find my resume attached." },
    });
    render(<ApplySession items={[mail, item("b", { company: "Next Co" })]} senders={{ m: { from: "Jane Doe <jane@example.com>", via: "imap" } }} onClose={vi.fn()} />);
    const card = screen.getByRole("article", { name: /Mail Co/ });
    expect(within(card).getByText("Application: Designer")).toBeInTheDocument();
    expect(within(card).getByLabelText("The email's message")).toHaveTextContent("Please find my resume attached.");
    expect(within(card).getByRole("link", { name: "Open in mail app" })).toHaveAttribute("href", expect.stringMatching(/^mailto:hr@mailco\.rw\?subject=/));
    await user.click(within(card).getByRole("button", { name: "Send from your mailbox" }));
    // The confirmation says what goes where, with both PDFs, before anything is sent.
    const confirm = screen.getByRole("alertdialog", { name: "Send this application?" });
    expect(confirm).toHaveTextContent("Jane Doe – Ledgerly – Resume.pdf, Jane Doe – Ledgerly – Cover letter.pdf");
    expect(sendWithGmail).not.toHaveBeenCalled();
    await user.click(within(confirm).getByRole("button", { name: "Send now" }));
    expect(sendWithGmail).toHaveBeenCalledWith({ id: "m" });
    expect(await screen.findByText(sentLine("Mail Co"))).toBeInTheDocument();
    expect(screen.getByRole("article", { name: /Next Co/ })).toBeInTheDocument();
  });

  it("without a connected mailbox, says how to send it from the mail app, attachments and all (hunt)", () => {
    const mail = item("m", { apply: { way: "EMAIL", email: "hr@mailco.rw", url: "", said: true }, email: { to: "", subject: "Hi", body: "Hello" } });
    render(<ApplySession items={[mail]} onClose={vi.fn()} />);
    const card = screen.getByRole("article", { name: /Ledgerly/ });
    expect(within(card).queryByRole("button", { name: /Send/ })).not.toBeInTheDocument();
    // The posting's address stands in for an email written without one.
    expect(within(card).getByRole("link", { name: "Open in mail app" })).toHaveAttribute("href", "mailto:hr@mailco.rw?subject=Hi&body=Hello");
    const steps = within(card).getByRole("list", { name: "Sending it from your mail app" });
    expect(steps).toHaveTextContent("Attach your PDFs");
    expect(steps).toHaveTextContent("press “I applied”");
    expect(within(card).getByRole("link", { name: "connect your mailbox in Settings" })).toHaveAttribute("href", "/settings?section=mailbox");
  });

  it("says what to expect on the employer's site, and copies every detail at once (hunt)", async () => {
    const user = userEvent.setup();
    render(<ApplySession items={[item("s", { apply: { way: "SITE", email: "", url: "https://ledgerly.example/jobs/1", said: true } })]} onClose={vi.fn()} />);
    const card = screen.getByRole("article", { name: /Ledgerly/ });
    expect(within(card).getByText("What to expect on their site")).toBeInTheDocument();
    expect(within(card).getByText(/make an account first. Use/)).toHaveTextContent("jane@example.com");
    expect(within(card).getByText(/I'm not a robot/)).toBeInTheDocument();
    expect(within(card).getByText(/They save to your Downloads folder/)).toBeInTheDocument();
    await user.click(within(card).getByRole("button", { name: "Copy All my details" }));
    expect(copyText).toHaveBeenCalledWith("Name: Jane Doe\nEmail: jane@example.com\nCity: Kigali\nCountry: Rwanda\nHeadline: Designer");
  });

  it("lets the user say how a posting wants it, and shows that way at once", async () => {
    const user = userEvent.setup();
    render(<ApplySession items={[item("u", { apply: { way: "UNKNOWN", email: "", url: "https://ledgerly.example/jobs/1", said: false } })]} onClose={vi.fn()} />);
    const card = screen.getByRole("article", { name: /Ledgerly/ });
    expect(within(card).getByText("How do they want it?")).toBeInTheDocument();
    await user.click(within(card).getByRole("button", { name: "An email" }));
    expect(await within(card).findByText("Send it by email")).toBeInTheDocument();
    expect(within(card).getByText("They ask for:")).toBeInTheDocument();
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

describe("less typing in the apply session (hunt)", () => {
  const answers = [
    { id: "s", question: "Salary expectation", answer: "RWF 1,200,000 a month" },
    { id: "n", question: "Notice period", answer: "One month" },
  ];

  it("copies a saved answer with a click, and points to the Profile page while there are none", async () => {
    const user = userEvent.setup();
    const { unmount } = render(<ApplySession items={[item("a")]} answers={answers} onClose={vi.fn()} />);
    const list = screen.getByRole("list", { name: "Copy a saved answer" });
    await user.click(within(list).getByRole("button", { name: "Copy Salary expectation" }));
    expect(copyText).toHaveBeenCalledWith("RWF 1,200,000 a month");
    expect(within(list).getByRole("button", { name: "Salary expectation copied" })).toBeInTheDocument();
    unmount();

    render(<ApplySession items={[item("a")]} onClose={vi.fn()} />);
    expect(screen.queryByRole("list", { name: "Copy a saved answer" })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Save your answers once" })).toHaveAttribute("href", "/profile?section=answers");
  });

  it("asks the posting's page once as an application comes up, and warns when it has closed", async () => {
    vi.mocked(checkPostingOpen).mockResolvedValueOnce({ ok: true, data: { state: "closed", why: "The posting's page is gone (the site answered 404). It has probably closed." } });
    render(<ApplySession items={[item("a"), item("b", { postingUrl: "" })]} onClose={vi.fn()} />);
    expect(await screen.findByText("This posting may have closed.")).toBeInTheDocument();
    expect(screen.getByText(/the site answered 404/)).toBeInTheDocument();
    expect(checkPostingOpen).toHaveBeenCalledTimes(1);
    expect(checkPostingOpen).toHaveBeenCalledWith({ id: "a" });
  });

  it("says nothing when the page looks open, couldn't be checked, or there's no link to ask", async () => {
    const user = userEvent.setup();
    vi.mocked(checkPostingOpen).mockResolvedValueOnce({ ok: true, data: { state: "unknown", why: "The site didn't let hunt read the page." } });
    render(<ApplySession items={[item("a"), item("b", { postingUrl: "" })]} onClose={vi.fn()} />);
    await screen.findByText("1 of 2");
    expect(screen.queryByText("This posting may have closed.")).not.toBeInTheDocument();
    await user.keyboard("l");
    expect(screen.getByText("2 of 2")).toBeInTheDocument();
    expect(checkPostingOpen).toHaveBeenCalledTimes(1);
  });

  it("says what was already sent to the same company", () => {
    render(<ApplySession items={[item("a", { before: [{ id: "old-1", role: "Product Designer", on: "3 Oct 2026" }, { id: "old-0", role: "Intern", on: "1 Feb 2025" }] })]} onClose={vi.fn()} />);
    const note = screen.getByRole("note");
    expect(note).toHaveTextContent("You applied to Ledgerly before: for Product Designer on 3 Oct 2026, and once before that. Make sure this isn't the same job twice.");
    expect(within(note).getByRole("link", { name: "Product Designer" })).toHaveAttribute("href", "/applications/old-1");
  });

  it("shows the day to apply by, and lets it be set right or cleared", async () => {
    const user = userEvent.setup();
    render(<ApplySession items={[item("a", { deadlineSoon: true })]} onClose={vi.fn()} />);
    const steps = screen.getByRole("region", { name: "What you need to apply" });
    expect(within(steps).getByText("Apply by Thu 15 Oct · 18 days")).toBeInTheDocument();
    await user.click(within(steps).getByRole("button", { name: "Change date" }));
    const field = within(steps).getByLabelText("Apply by");
    expect(field).toHaveValue("2026-10-15");
    await user.clear(field);
    await user.type(field, "2026-10-20");
    await user.click(within(steps).getByRole("button", { name: "Save date" }));
    expect(saveDeadline).toHaveBeenCalledWith({ id: "a", deadline: "2026-10-20" });
    expect(await within(steps).findByText("Apply by 20 Oct 2026")).toBeInTheDocument();

    await user.click(within(steps).getByRole("button", { name: "Change date" }));
    await user.click(within(steps).getByRole("button", { name: "No closing date" }));
    expect(saveDeadline).toHaveBeenLastCalledWith({ id: "a", deadline: "" });
    expect(await within(steps).findByText("No closing date saved.")).toBeInTheDocument();
    expect(within(steps).getByRole("button", { name: "Add one" })).toBeInTheDocument();
  });

  it("drafts answers to a pasted form's questions with AI, each to copy, and offers none of that without it", async () => {
    const user = userEvent.setup();
    const { unmount } = render(<ApplySession items={[item("a")]} onClose={vi.fn()} />);
    expect(screen.queryByRole("button", { name: /Paste its questions/ })).not.toBeInTheDocument();
    unmount();

    render(<ApplySession items={[item("a")]} aiReady onClose={vi.fn()} />);
    await user.click(screen.getByRole("button", { name: /Paste its questions/ }));
    await user.type(screen.getByLabelText("The form's questions"), "Why us?");
    await user.click(screen.getByRole("button", { name: "Draft answers" }));
    const drafts = await screen.findByRole("list", { name: "Draft answers" });
    expect(answerFormQuestions).toHaveBeenCalledWith({ id: "a", questions: "Why us?" });
    expect(within(drafts).getByText("Because I build ledgers.")).toBeInTheDocument();
    await user.click(within(drafts).getByRole("button", { name: "Copy answer 1" }));
    expect(copyText).toHaveBeenLastCalledWith("Because I build ledgers.");
  });
});

describe("To apply (hunt)", () => {
  const queue: ApplyQueue = {
    answers: [],
    ready: [item("a", { deadlineSoon: true, approvedOn: "3 Oct" }), item("b", { company: "Kestrel Maps", role: "Mobile Designer", deadline: null, fit: null, safety: scam })],
    waiting: [{ candidateId: "cand-1", applicationId: "agent-app", company: "Northwind", role: "Data Analyst", safety: null, draftedOn: "1 Oct" }],
    unwritten: 2,
  };

  it("lists the drafts ready to go out, the job agent's waiting for a yes, and says who sends", () => {
    render(<ApplyScreen queue={queue} />);
    expect(screen.getByRole("heading", { level: 1, name: "To apply" })).toBeInTheDocument();
    expect(screen.getByText(/Nothing goes out without your click/)).toBeInTheDocument();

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
    render(<ApplyScreen queue={{ answers: [], ready: [], waiting: [], unwritten: 0 }} />);
    expect(screen.getByText(/Nothing is waiting to go out/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Positions" })).toHaveAttribute("href", "/jobs");
    expect(screen.queryByRole("region", { name: "Waiting for your yes" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Start applying" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});
