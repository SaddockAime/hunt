import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { toast } from "@/components/toast";
import { addStarterAnswers, createAnswer, removeAnswer, restoreAnswer, saveAnswer } from "@/lib/answer-actions";
import { STARTER_QUESTIONS, type AnswerItem } from "@/lib/answers";

import { AnswersSection } from "./answers-section";

vi.mock("@/lib/answer-actions", () => ({
  createAnswer: vi.fn(async () => ({ ok: true, data: { id: "new", question: "", answer: "" } })),
  addStarterAnswers: vi.fn(),
  saveAnswer: vi.fn(async () => ({ ok: true, data: null })),
  removeAnswer: vi.fn(async () => ({ ok: true, data: { sort: 1 } })),
  restoreAnswer: vi.fn(async (entry: AnswerItem) => ({ ok: true, data: { id: entry.id, question: entry.question, answer: entry.answer } })),
}));
vi.mock("@/components/toast", () => ({ toast: vi.fn(), toastResult: (result: unknown) => result }));

const salary = { id: "s", question: "Salary expectation", answer: "RWF 1,200,000 a month" };
const notice = { id: "n", question: "Notice period or earliest start date", answer: "One month" };

function Section({ initial }: { initial: AnswerItem[] }) {
  const [answers, setAnswers] = useState(initial);
  return <AnswersSection answers={answers} setAnswers={setAnswers} />;
}

beforeEach(() => {
  for (const mock of [createAnswer, addStarterAnswers, saveAnswer, removeAnswer, restoreAnswer, toast]) vi.mocked(mock).mockClear();
});

describe("Answers for forms (hunt)", () => {
  it("starts empty with the usual questions a click away, and warns against keeping ID or bank numbers", async () => {
    const starters = STARTER_QUESTIONS.map((question, index) => ({ id: `q${index}`, question, answer: "" }));
    vi.mocked(addStarterAnswers).mockResolvedValue({ ok: true, data: starters });
    const user = userEvent.setup();
    render(<Section initial={[]} />);
    expect(screen.getByText(/Don't keep ID, passport or bank numbers here/)).toBeInTheDocument();
    expect(screen.queryByRole("list", { name: "Answers for forms" })).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "+ Add the usual questions" }));
    const rows = within(screen.getByRole("list", { name: "Answers for forms" })).getAllByRole("listitem");
    expect(rows).toHaveLength(5);
    expect(screen.getByLabelText("Question 1")).toHaveValue("Salary expectation");
    expect(screen.getByLabelText("Answer 3: Right to work")).toHaveValue("");
    // They're all there now, so there's nothing more to add of them.
    expect(screen.queryByRole("button", { name: "+ Add the usual questions" })).not.toBeInTheDocument();
  });

  it("saves a question and its answer as they're typed", async () => {
    const user = userEvent.setup();
    render(<Section initial={[salary]} />);
    const box = screen.getByLabelText("Answer 1: Salary expectation");
    await user.clear(box);
    await user.type(box, "Negotiable");
    await user.tab();
    expect(saveAnswer).toHaveBeenLastCalledWith({ id: "s", question: "Salary expectation", answer: "Negotiable" });
    await user.type(screen.getByLabelText("Question 1"), " (gross)");
    await user.tab();
    expect(saveAnswer).toHaveBeenLastCalledWith({ id: "s", question: "Salary expectation (gross)", answer: "Negotiable" });
  });

  it("adds a question of the user's own, with the cursor in it", async () => {
    const user = userEvent.setup();
    render(<Section initial={[salary]} />);
    await user.click(screen.getByRole("button", { name: "+ Add a question" }));
    expect(createAnswer).toHaveBeenCalledWith({});
    expect(screen.getByLabelText("Question 2")).toHaveFocus();
  });

  it("removes an answer at once, with Undo putting it back where it was", async () => {
    const user = userEvent.setup();
    render(<Section initial={[salary, notice]} />);
    await user.click(screen.getByRole("button", { name: "Remove answer 1" }));
    expect(removeAnswer).toHaveBeenCalledWith({ id: "s" });
    expect(screen.getByLabelText("Question 1")).toHaveValue(notice.question);
    expect(toast).toHaveBeenCalledWith("Removed an answer.", expect.objectContaining({ action: expect.objectContaining({ label: "Undo" }) }));

    const undo = vi.mocked(toast).mock.calls[0][1]!.action!.onClick;
    await undo();
    expect(restoreAnswer).toHaveBeenCalledWith({ ...salary, sort: 1 });
    expect(await screen.findByLabelText("Question 2")).toHaveValue(notice.question);
    expect(screen.getByLabelText("Question 1")).toHaveValue(salary.question);
  });

  it("lets a blank one go without a word, and says why when something fails", async () => {
    const user = userEvent.setup();
    render(<Section initial={[{ id: "b", question: "Something", answer: " " }]} />);
    await user.click(screen.getByRole("button", { name: "Remove answer 1" }));
    expect(toast).not.toHaveBeenCalled();

    vi.mocked(createAnswer).mockResolvedValueOnce({ ok: false, error: "That's 30 answers already. Remove one you no longer need first." });
    await user.click(screen.getByRole("button", { name: "+ Add a question" }));
    expect(toast).toHaveBeenCalledWith("That's 30 answers already. Remove one you no longer need first.");
  });
});
