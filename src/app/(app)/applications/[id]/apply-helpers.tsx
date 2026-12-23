"use client";

import { Check, Copy } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useSafeTransition } from "@/hooks/use-safe-transition";

import { toast, toastResult } from "@/components/toast";
import { Button } from "@/components/ui/button";
import { controlClassName } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { answerFormQuestions, checkPostingOpen, saveDeadline } from "@/lib/apply-actions";
import type { AppliedBefore } from "@/lib/applied-before";
import { cn } from "@/lib/cn";
import { copyText } from "@/lib/copy-text";
import { formatCalendarDate } from "@/lib/dates";
import type { StillOpen } from "@/lib/still-open";

// hunt: the small helpers of Ready to send and the apply session, so there's
// less to type and less to find out the hard way: the day to apply by,
// whether the posting is still open, what was already sent to the same
// company, and draft answers to a form's questions.

/** A click-to-copy chip: a form's field, a saved answer. */
export function CopyChip({ label, title, done, onClick }: { label: string; title: string; done: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      title={title}
      aria-label={done ? `${label} copied` : `Copy ${label}`}
      onClick={onClick}
      className="inline-flex max-w-full items-center gap-1 rounded-full border border-line-card px-2.5 py-1 text-meta text-ink hover:bg-track"
    >
      {done ? <Check size={12} aria-hidden="true" className="shrink-0" /> : <Copy size={12} aria-hidden="true" className="shrink-0" />}
      <span className="truncate">{label}</span>
    </button>
  );
}

/** What the page already knows about the day to apply by: the day, and how the application says it. */
export type ApplyByDay = {
  /** "2026-10-15", or null without one. */
  day: string | null;
  /** "Apply by Thu 15 Oct · in 3 days", as the application's flag says it; null without a day. */
  text: string | null;
  soon: boolean;
};

/**
 * The day to apply by, which hunt read from the posting or its source, and
 * the user can set right: added, changed or cleared here.
 */
export function ApplyBy({ applicationId, deadline }: { applicationId: string; deadline: ApplyByDay }) {
  const router = useRouter();
  /** What was saved here since the page was drawn: undefined while nothing was. */
  const [saved, setSaved] = useState<string | null | undefined>(undefined);
  const [editing, setEditing] = useState(false);
  const day = saved === undefined ? deadline.day : saved;
  const [draft, setDraft] = useState(day ?? "");
  const [pending, startTransition] = useSafeTransition();

  const save = (next: string) =>
    startTransition(async () => {
      const result = toastResult(await saveDeadline({ id: applicationId, deadline: next }));
      if (!result.ok) return;
      setSaved(result.data.deadline);
      setDraft(result.data.deadline ?? "");
      setEditing(false);
      router.refresh();
    });

  if (!editing) {
    // The page's own words while they still fit; after a change here, the plain date until the page is drawn again.
    const text = day === null ? null : day === deadline.day && deadline.text ? deadline.text : `Apply by ${formatCalendarDate(new Date(`${day}T00:00:00Z`))}`;
    return (
      <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-meta text-muted">
        <span className={cn(text && day === deadline.day && deadline.soon && "text-warning")}>{text ?? "No closing date saved."}</span>
        <button type="button" className="min-h-6 underline-offset-2 hover:text-ink hover:underline" onClick={() => setEditing(true)}>
          {day ? "Change date" : "Add one"}
        </button>
      </p>
    );
  }
  return (
    <form
      className="flex flex-wrap items-center gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        if (!pending) save(draft);
      }}
    >
      <Input aria-label="Apply by" type="date" value={draft} onChange={(event) => setDraft(event.target.value)} className="w-[170px]" />
      <Button type="submit" variant="secondary" size="sm" aria-disabled={pending || undefined}>
        Save date
      </Button>
      {day && (
        <Button type="button" variant="text" size="sm" aria-disabled={pending || undefined} onClick={() => !pending && save("")}>
          No closing date
        </Button>
      )}
      <Button type="button" variant="text" size="sm" onClick={() => (setDraft(day ?? ""), setEditing(false))}>
        Cancel
      </Button>
    </form>
  );
}

/**
 * "Still open?" in the apply session: asks the posting's page once as the
 * application comes up, and warns when the page is gone or says it's closed.
 * It says nothing when the page looks open or couldn't be checked: no news
 * isn't a promise.
 */
export function StillOpenNotice({ applicationId, hasLink }: { applicationId: string; hasLink: boolean }) {
  const [answer, setAnswer] = useState<StillOpen | null>(null);
  useEffect(() => {
    if (!hasLink) return;
    let current = true;
    void checkPostingOpen({ id: applicationId }).then((result) => {
      if (current && result.ok) setAnswer(result.data);
    });
    return () => {
      current = false;
    };
  }, [applicationId, hasLink]);

  if (answer?.state !== "closed") return null;
  return (
    <p role="status" className="rounded-card bg-warning-surface px-4 py-2.5 text-[13.5px] text-ink">
      <span className="font-medium text-warning">This posting may have closed.</span> {answer.why} Open it to make sure before you spend time on it.
    </p>
  );
}

/** "You applied to Ledgerly for Backend Engineer on 3 Oct 2026", with the way to that application. */
export function AppliedBeforeNotice({ company, before }: { company: string; before: readonly AppliedBefore[] }) {
  if (before.length === 0) return null;
  const [latest, ...earlier] = before;
  return (
    <p role="note" className="rounded-card bg-track px-4 py-2.5 text-[13.5px] text-ink">
      You applied to {company.trim() || "this company"} before: for{" "}
      <Link href={`/applications/${latest.id}`} className="text-link underline-offset-2 hover:underline">
        {latest.role}
      </Link>{" "}
      on {latest.on}
      {earlier.length > 0 && `, and ${earlier.length === 1 ? "once" : `${earlier.length} times`} before that`}. Make sure this isn&apos;t the same job twice.
    </p>
  );
}

/**
 * "Paste the form's questions" (with AI): the questions as the form asks
 * them, and a draft answer to each, to copy. Nothing is saved, and nothing
 * goes anywhere but the AI provider the user chose.
 */
export function FormQuestions({ applicationId }: { applicationId: string }) {
  const [open, setOpen] = useState(false);
  const [questions, setQuestions] = useState("");
  const [answers, setAnswers] = useState<{ question: string; answer: string }[] | null>(null);
  const [copied, setCopied] = useState<number | null>(null);
  const [pending, startTransition] = useSafeTransition();

  const draft = () =>
    startTransition(async () => {
      const result = await answerFormQuestions({ id: applicationId, questions });
      if (!result.ok) return void toast(result.error);
      setAnswers(result.data.answers);
    });

  const copy = async (index: number, text: string) => {
    if (!(await copyText(text))) return void toast("That didn't copy. Select it and copy it yourself.");
    setCopied(index);
    window.setTimeout(() => setCopied((current) => (current === index ? null : current)), 1500);
  };

  if (!open)
    return (
      <button type="button" className="self-start text-meta text-muted underline-offset-2 hover:text-ink hover:underline" onClick={() => setOpen(true)}>
        The form asks something else? Paste its questions
      </button>
    );
  return (
    <div className="flex flex-col gap-2">
      <textarea
        aria-label="The form's questions"
        rows={3}
        maxLength={8000}
        value={questions}
        placeholder={"Paste the questions as the form asks them, e.g.\nWhy do you want to work with us?\nWhat is your notice period?"}
        onChange={(event) => setQuestions(event.target.value)}
        className={cn(controlClassName, "min-h-[76px] px-3 py-[9px] leading-[1.5] placeholder:text-muted")}
      />
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="secondary" size="sm" aria-disabled={pending || !questions.trim() || undefined} onClick={() => !pending && questions.trim() && draft()}>
          {pending ? "Drafting answers…" : answers ? "Draft again" : "Draft answers"}
        </Button>
        <span className="text-meta text-muted">The AI drafts from your profile and saved answers. Read each one before you use it.</span>
      </div>
      {answers && (
        <ol aria-label="Draft answers" className="flex flex-col gap-2.5">
          {answers.map((entry, index) => (
            <li key={index} className="flex flex-col gap-1 rounded-card border border-line-card px-3 py-2.5">
              <p className="text-meta text-muted">{entry.question}</p>
              <p className="text-sm break-words whitespace-pre-wrap text-ink">{entry.answer}</p>
              <div>
                <CopyChip label={`answer ${index + 1}`} title={entry.answer} done={copied === index} onClick={() => void copy(index, entry.answer)} />
              </div>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
