"use client";

import { useEffect, useRef, useState } from "react";

import { useTrackSave } from "@/components/save-tracker";
import { toast } from "@/components/toast";
import { Button } from "@/components/ui/button";
import { controlClassName } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { useAutosave } from "@/hooks/use-autosave";
import { addStarterAnswers, createAnswer, removeAnswer, restoreAnswer, saveAnswer } from "@/lib/answer-actions";
import { MAX_ANSWER, MAX_QUESTION, STARTER_QUESTIONS, type AnswerItem } from "@/lib/answers";
import { cn } from "@/lib/cn";

/**
 * Answers for forms (hunt): what application forms ask every time, written
 * once. Each is copied with a click in Ready to send and the apply session.
 * "Add the usual questions" starts the list; typing autosaves; Remove takes
 * effect at once, with Undo.
 */
export function AnswersSection({ answers, setAnswers }: { answers: AnswerItem[]; setAnswers: (change: (answers: AnswerItem[]) => AnswerItem[]) => void }) {
  const track = useTrackSave();
  const [busy, setBusy] = useState(false);
  const [createdId, setCreatedId] = useState<string | null>(null);

  // For the toast's Undo, which runs after later changes.
  const latest = useRef(answers);
  useEffect(() => {
    latest.current = answers;
  });

  const missingStarters = STARTER_QUESTIONS.some((text) => !answers.some((entry) => entry.question.trim().toLowerCase() === text.toLowerCase()));

  async function add() {
    setBusy(true);
    const result = await track(createAnswer({}));
    setBusy(false);
    if (!result.ok) return toast(result.error);
    setAnswers((current) => [...current, result.data]);
    setCreatedId(result.data.id);
  }

  async function addUsual() {
    setBusy(true);
    const result = await track(addStarterAnswers({}));
    setBusy(false);
    if (!result.ok) return toast(result.error);
    // What was typed meanwhile stays; only the new rows come in.
    setAnswers((current) => [...current, ...result.data.filter((entry) => !current.some((have) => have.id === entry.id))]);
  }

  async function remove(entry: AnswerItem) {
    const index = answers.findIndex((item) => item.id === entry.id);
    const putBack = (restored: AnswerItem) => setAnswers(() => latest.current.toSpliced(Math.min(index, latest.current.length), 0, restored));

    setAnswers((current) => current.filter((item) => item.id !== entry.id));
    const result = await track(removeAnswer({ id: entry.id }));
    if (!result.ok) {
      putBack(entry);
      return toast(result.error);
    }
    // A blank one is gone without a word.
    if (!entry.answer.trim()) return;
    toast("Removed an answer.", {
      action: {
        label: "Undo",
        onClick: async () => {
          const restored = await track(restoreAnswer({ ...entry, sort: result.data.sort }));
          if (!restored.ok) return toast(restored.error);
          putBack(restored.data);
        },
      },
    });
  }

  return (
    <div className="flex flex-col gap-4">
      <p className="rounded-card bg-track px-4 py-2.5 text-meta text-muted">
        Don&apos;t keep ID, passport or bank numbers here. No honest employer needs them before an interview, and a form that asks for them is a warning sign.
      </p>
      {answers.length > 0 && (
        <ol aria-label="Answers for forms" className="flex flex-col gap-4">
          {answers.map((entry, index) => (
            <AnswerRow
              key={entry.id}
              entry={entry}
              number={index + 1}
              autoFocus={entry.id === createdId}
              onChange={(change) => setAnswers((current) => current.map((item) => (item.id === entry.id ? { ...item, ...change } : item)))}
              onRemove={() => void remove(entry)}
            />
          ))}
        </ol>
      )}
      <div className="flex flex-wrap gap-2">
        {missingStarters && (
          <Button variant={answers.length === 0 ? "primary" : "secondary"} size="sm" onClick={() => void addUsual()} disabled={busy}>
            + Add the usual questions
          </Button>
        )}
        <Button variant="secondary" size="sm" onClick={() => void add()} disabled={busy}>
          + Add a question
        </Button>
      </div>
    </div>
  );
}

function AnswerRow({
  entry,
  number,
  autoFocus,
  onChange,
  onRemove,
}: {
  entry: AnswerItem;
  number: number;
  autoFocus: boolean;
  onChange: (change: Partial<AnswerItem>) => void;
  onRemove: () => void;
}) {
  const track = useTrackSave();
  const { flush } = useAutosave(entry, (value) => track(saveAnswer(value)));
  return (
    <li className="flex items-start gap-3">
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <Input
          aria-label={`Question ${number}`}
          // Only one that was just added takes focus.
          autoFocus={autoFocus}
          maxLength={MAX_QUESTION}
          value={entry.question}
          placeholder="What the form asks, e.g. Salary expectation"
          onChange={(event) => onChange({ question: event.target.value })}
          onBlur={flush}
        />
        <textarea
          aria-label={`Answer ${number}${entry.question.trim() ? `: ${entry.question.trim()}` : ""}`}
          rows={1}
          maxLength={MAX_ANSWER}
          value={entry.answer}
          placeholder="Your answer, as you'd write it in the form"
          onChange={(event) => onChange({ answer: event.target.value })}
          onBlur={flush}
          className={cn(controlClassName, "min-h-[42px] resize-none px-3 py-[9px] leading-[1.5] [field-sizing:content] placeholder:text-muted")}
        />
      </div>
      <Button variant="danger-text" size="sm" className="mt-1.5" aria-label={`Remove answer ${number}`} onClick={onRemove}>
        Remove
      </Button>
    </li>
  );
}
