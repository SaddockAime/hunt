"use client";

import Link from "next/link";
import { Dialog } from "radix-ui";
import { useState } from "react";
import { useSafeTransition } from "@/hooks/use-safe-transition";

import { changeStatus } from "@/components/change-status";
import { toast, toastResult } from "@/components/toast";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { ApplicationStatus, ReplyKind } from "@/generated/prisma/enums";
import { REPLY_LABELS } from "@/lib/activity";
import { cn } from "@/lib/cn";
import type { Journey } from "@/lib/journey";
import type { ReplyTracking } from "@/lib/reply-tracking";
import { logFollowUp, logReply, readPastedReply } from "@/lib/journey-actions";
import { statusInfo } from "@/lib/status";

// hunt: an application's journey across the top of its page: Draft → Sent →
// Screening → Interview → Offer, each with the day it got there. Once it's
// sent, two things can be logged by hand here, so the journey is whole
// without Gmail: "They replied" and "I followed up".

/** The kinds in the order people meet them. */
const KINDS: ReplyKind[] = [ReplyKind.ACKNOWLEDGEMENT, ReplyKind.QUESTION, ReplyKind.INTERVIEW, ReplyKind.OFFER, ReplyKind.REJECTION, ReplyKind.OTHER];

/** Today in the browser's time zone, "2026-10-22", as a date input takes it. */
function today(): string {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
}

export function JourneyStrip({
  id,
  journey,
  sent,
  open,
  aiReady,
  tracking,
}: {
  id: string;
  journey: Journey;
  /** It went out, so a reply or a follow-up can be logged. */
  sent: boolean;
  /** Still in progress: a follow-up makes sense. */
  open: boolean;
  aiReady: boolean;
  /** Whether hunt follows its replies, said under the journey while it's in progress. */
  tracking?: ReplyTracking;
}) {
  const [replying, setReplying] = useState(false);
  const [pending, startTransition] = useSafeTransition();
  const followUp = () =>
    startTransition(async () => {
      toastResult(await logFollowUp({ id }));
    });

  return (
    <section aria-label="Journey" className="flex flex-wrap items-center gap-x-5 gap-y-2 border-b border-line px-6 py-2.5">
      <ol className="flex min-w-0 flex-wrap items-center gap-y-1 text-meta">
        {journey.steps.map((step, index) => (
          <li key={step.key} aria-current={step.current ? "step" : undefined} className="flex items-center">
            {index > 0 && <span aria-hidden="true" className={cn("mx-2 h-px w-4", step.reached ? "bg-ink" : "bg-line-strong")} />}
            <span className={cn("flex items-baseline gap-1.5", step.reached ? "text-ink" : "text-muted", step.current && "font-medium")}>
              <span aria-hidden="true" className={cn("size-2 flex-none translate-y-[-1px] self-center rounded-full border", step.reached ? "border-ink bg-ink" : "border-line-strong")} />
              {step.label}
              {step.date && <span className="font-normal text-muted">{step.date}</span>}
              <span className="sr-only">{step.reached ? (step.current ? " (where it is now)" : "") : " (not yet)"}</span>
            </span>
          </li>
        ))}
        {journey.ended && (
          <li aria-current="step" className="flex items-center">
            <span aria-hidden="true" className="mx-2 h-px w-4 bg-ink" />
            <span className="flex items-baseline gap-1.5 font-medium text-ink">
              {journey.ended.label}
              {journey.ended.date && <span className="font-normal text-muted">{journey.ended.date}</span>}
            </span>
          </li>
        )}
      </ol>
      {sent && (
        <div className="ml-auto flex flex-none gap-2">
          <Button variant="secondary" size="sm" onClick={() => setReplying(true)}>
            They replied
          </Button>
          {open && (
            <Button variant="secondary" size="sm" aria-disabled={pending || undefined} onClick={() => !pending && followUp()}>
              I followed up
            </Button>
          )}
        </div>
      )}
      {tracking && sent && open && (
        <p className={cn("basis-full text-meta", tracking.state === "reading" ? "text-muted" : "text-warning")}>
          {tracking.text}
          {tracking.fix && (
            <>
              {" "}
              <Link href={tracking.fix.href} className="font-medium text-ink underline underline-offset-2">
                {tracking.fix.label}
              </Link>
            </>
          )}
        </p>
      )}
      {replying && <ReplyDialog id={id} aiReady={aiReady} onClose={() => setReplying(false)} />}
    </section>
  );
}

/**
 * "They replied": what it was, the day it came, and its text when the user
 * wants it kept. With an AI model, "Read it for me" says what a pasted reply
 * is. Once logged, it offers the status that reply leads to, in one click.
 */
function ReplyDialog({ id, aiReady, onClose }: { id: string; aiReady: boolean; onClose: () => void }) {
  const [kind, setKind] = useState<ReplyKind>(ReplyKind.ACKNOWLEDGEMENT);
  const [on, setOn] = useState(today);
  const [text, setText] = useState("");
  const [summary, setSummary] = useState("");
  const [reading, setReading] = useState(false);
  const [saving, setSaving] = useState(false);
  /** Logged: the status it leads to, to take or leave. */
  const [suggest, setSuggest] = useState<ApplicationStatus | null>(null);

  const read = async () => {
    if (reading) return;
    setReading(true);
    const result = await readPastedReply({ id, text });
    setReading(false);
    if (!result.ok) return void toast(result.error);
    setKind(result.data.kind);
    setSummary(result.data.summary);
  };

  const save = async () => {
    if (saving) return;
    setSaving(true);
    const result = toastResult(await logReply({ id, kind, on, text, summary }));
    setSaving(false);
    if (!result.ok) return;
    if (result.data.suggest) setSuggest(result.data.suggest);
    else onClose();
  };

  const move = async () => {
    if (suggest) await changeStatus(id, suggest);
    onClose();
  };

  return (
    <Dialog.Root open onOpenChange={(open) => !open && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-black/40" />
        <Dialog.Content className="fixed top-1/2 left-1/2 z-50 flex max-h-[calc(100vh-48px)] w-[min(480px,calc(100vw-32px))] -translate-x-1/2 -translate-y-1/2 flex-col gap-4 overflow-y-auto rounded-dialog border border-line-popover bg-card p-6 shadow-menu">
          <Dialog.Title className="font-serif text-[22px] leading-tight">They replied</Dialog.Title>
          {suggest ? (
            <>
              <Dialog.Description className="text-sm">
                Logged. Move this application to <strong className="font-medium">{statusInfo(suggest).label}</strong>?
              </Dialog.Description>
              <div className="flex justify-end gap-2">
                <Button variant="secondary" onClick={onClose}>
                  Leave it as it is
                </Button>
                <Button onClick={() => void move()}>Move to {statusInfo(suggest).label}</Button>
              </div>
            </>
          ) : (
            <form
              className="flex flex-col gap-4"
              onSubmit={(event) => {
                event.preventDefault();
                void save();
              }}
            >
              <Dialog.Description className="text-meta text-muted">
                For a reply that didn&apos;t come through Gmail: a call, a message, a letter, a mail to another address. It goes on this application&apos;s timeline, and “Quiet for” starts again.
              </Dialog.Description>
              <Select
                label="What was it?"
                value={kind}
                onChange={(event) => {
                  setKind(event.target.value as ReplyKind);
                  setSummary("");
                }}
              >
                {KINDS.map((value) => (
                  <option key={value} value={value}>
                    {REPLY_LABELS[value]}
                  </option>
                ))}
              </Select>
              <Input type="date" label="When did it come?" value={on} max={today()} onChange={(event) => setOn(event.target.value)} required />
              <Textarea
                label="What they wrote"
                hint="Optional. Paste it to keep it with the application; it stays in your own database."
                rows={5}
                maxLength={20_000}
                value={text}
                onChange={(event) => {
                  setText(event.target.value);
                  setSummary("");
                }}
              />
              {summary && (
                <p role="status" className="rounded-card bg-track px-3 py-2 text-meta">
                  Your AI model reads it as: {summary}
                </p>
              )}
              <div className="flex flex-wrap items-center gap-2">
                {aiReady && (
                  <Button variant="text" size="sm" aria-disabled={reading || text.trim().length < 20 || undefined} onClick={() => text.trim().length >= 20 && void read()}>
                    {reading ? "Reading…" : "Read it for me"}
                  </Button>
                )}
                <Dialog.Close asChild>
                  <Button variant="secondary" className="ml-auto">
                    Cancel
                  </Button>
                </Dialog.Close>
                <Button type="submit" aria-disabled={saving || undefined}>
                  Log reply
                </Button>
              </div>
              {aiReady && <p className="text-meta text-muted">“Read it for me” sends what you pasted to your AI provider, to say what kind of reply it is.</p>}
            </form>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
