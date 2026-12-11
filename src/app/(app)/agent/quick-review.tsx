"use client";

import { Dialog } from "radix-ui";
import { useState, type KeyboardEvent } from "react";

import { PreviewBody, PreviewReasons } from "@/components/listing";
import { EmployerCheck } from "@/components/employer-check";
import { SafetyNotice } from "@/components/safety-notice";
import { ScoreRing } from "@/components/score-ring";
import { Button, buttonClassName } from "@/components/ui/button";
import { KEY_HINT, PHONE_ACTIONS, PHONE_SHEET } from "@/components/ui/phone-sheet";
import type { AgentCandidateView } from "@/lib/agent/view";
import { fitWords, withoutPoints } from "@/lib/posting-coverage";

// Quick review (hunt, C7): Best finds one at a time, to decide fast. Apply
// prepares a draft (with AI, or from the base resume without), Skip
// dismisses the posting, Later leaves it in Best finds. Keys: A, S, L, O to
// open the posting, Esc to stop. Nothing here sends anything.

type Decision = "apply" | "skip" | "later";

/** The keys, by what they do; shown on the buttons too. */
const KEYS: Record<string, Decision | "open"> = { a: "apply", s: "skip", l: "later", o: "open" };

/** Long postings are cut here until "Show all" is clicked. */
const SHORT_TEXT = 1200;

export function QuickReview({
  candidates,
  aiReady,
  onApply,
  onSkip,
  onClose,
}: {
  /** The queue, as it was when the review started; it doesn't shift while the screen refreshes. */
  candidates: readonly AgentCandidateView[];
  aiReady: boolean;
  onApply: (candidate: AgentCandidateView) => void;
  onSkip: (candidate: AgentCandidateView) => void;
  onClose: () => void;
}) {
  const [index, setIndex] = useState(0);
  const [counts, setCounts] = useState<Record<Decision, number>>({ apply: 0, skip: 0, later: 0 });
  const [whole, setWhole] = useState(false);
  const candidate = candidates[index] ?? null;

  const decide = (decision: Decision) => {
    if (!candidate) return;
    if (decision === "apply") onApply(candidate);
    if (decision === "skip") onSkip(candidate);
    setCounts((current) => ({ ...current, [decision]: current[decision] + 1 }));
    setWhole(false);
    setIndex((current) => current + 1);
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.altKey || event.ctrlKey || event.metaKey || event.repeat) return;
    if (event.target instanceof HTMLElement && event.target.closest("input, textarea, select, [contenteditable]")) return;
    const action = KEYS[event.key.toLowerCase()];
    if (!action || !candidate) return;
    event.preventDefault();
    if (action === "open") {
      if (candidate.url) window.open(candidate.url, "_blank", "noopener,noreferrer");
      return;
    }
    decide(action);
  };

  const reasons = candidate ? [...candidate.reasons.map((text) => ({ text: withoutPoints(text), good: true })), ...candidate.redFlags.map((text) => ({ text: withoutPoints(text), good: false }))] : [];
  const text = candidate?.description.trim() ?? "";

  return (
    <Dialog.Root open onOpenChange={(open) => !open && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-black/40" />
        <Dialog.Content
          onKeyDown={onKeyDown}
          className={`fixed top-1/2 left-1/2 z-50 flex max-h-[calc(100vh-48px)] w-[min(760px,calc(100vw-32px))] -translate-x-1/2 -translate-y-1/2 flex-col gap-4 overflow-y-auto rounded-dialog border border-line-popover bg-card p-6 shadow-menu ${PHONE_SHEET}`}
        >
          <div className="flex items-baseline justify-between gap-4">
            <Dialog.Title className="font-serif text-[22px] leading-tight">Quick review</Dialog.Title>
            <p className="text-meta text-muted" aria-live="polite">
              {candidate ? `${index + 1} of ${candidates.length}` : "Done"}
            </p>
          </div>
          <Dialog.Description className="text-meta text-muted">
            Apply prepares a draft {aiReady ? "written by your AI" : "from your base resume and letter template, without AI"}; it waits under Drafts to review. Skip dismisses the posting. Nothing is ever sent.
          </Dialog.Description>

          {candidate ? (
            <article aria-label={candidate.title} className="flex flex-col gap-4 border-t border-line pt-4">
              <div className="flex items-start gap-4">
                <ScoreRing hit={candidate.coverage.hit} total={candidate.coverage.total} size="lg" />
                <div className="flex min-w-0 flex-col gap-0.5">
                  <h3 className="text-lg font-medium break-words text-ink">{candidate.title}</h3>
                  <p className="text-sm break-words text-muted">{[candidate.company, candidate.facts].filter(Boolean).join(" · ")}</p>
                  <p className="text-meta text-muted">
                    {fitWords(candidate.coverage)}
                    {candidate.coverage.total > 0 ? ` · ${candidate.coverage.hit} of ${candidate.coverage.total} requirements covered` : ""}
                    {candidate.origin ? ` · ${candidate.origin}` : ""}
                  </p>
                </div>
              </div>
              {candidate.appliedBefore && (
                <p role="note" className="rounded-card bg-track px-4 py-2.5 text-[13.5px] text-ink">
                  {candidate.appliedBefore} <span className="text-muted">Make sure this isn&apos;t the same job twice.</span>
                </p>
              )}
              <SafetyNotice check={candidate.safety} />
              <EmployerCheck key={candidate.id} company={candidate.company} url={candidate.url} description={candidate.description} initial={candidate.employer} />
              {reasons.length > 0 && <PreviewReasons reasons={reasons} />}
              {text && (
                <div role="region" aria-label="Posting text" className="rounded-card border border-line-card px-4 py-3">
                  <PreviewBody>{whole || text.length <= SHORT_TEXT ? text : `${text.slice(0, SHORT_TEXT).trimEnd()}…`}</PreviewBody>
                  {!whole && text.length > SHORT_TEXT && (
                    <Button variant="text" size="sm" onClick={() => setWhole(true)}>
                      Show the whole posting
                    </Button>
                  )}
                </div>
              )}
              <div className={`flex flex-wrap items-center gap-2 border-t border-line pt-4 ${PHONE_ACTIONS}`}>
                <Button size="sm" onClick={() => decide("apply")}>
                  Apply <Key>A</Key>
                </Button>
                <Button variant="secondary" size="sm" onClick={() => decide("later")}>
                  Later <Key>L</Key>
                </Button>
                <Button variant="secondary" size="sm" onClick={() => decide("skip")}>
                  Skip <Key>S</Key>
                </Button>
                {candidate.url && (
                  <a href={candidate.url} target="_blank" rel="noopener noreferrer" className={buttonClassName("text", "sm")}>
                    Open posting <Key>O</Key>
                    <span className="sr-only"> (opens in a new tab)</span>
                  </a>
                )}
                <Dialog.Close className={`${buttonClassName("text", "sm")} ml-auto`}>
                  Stop <Key>Esc</Key>
                </Dialog.Close>
              </div>
            </article>
          ) : (
            <div className="flex flex-col gap-4 border-t border-line pt-4">
              <p className="text-sm">
                That&apos;s all of them. {plural(counts.apply, "draft")} on the way, {counts.skip} skipped, {counts.later} left for later.
              </p>
              <Dialog.Close className={`${buttonClassName("primary", "sm")} self-start`}>Close</Dialog.Close>
            </div>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;

function Key({ children }: { children: string }) {
  return (
    <kbd aria-hidden="true" className={KEY_HINT}>
      {children}
    </kbd>
  );
}
