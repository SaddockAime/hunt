"use client";

import Link from "next/link";
import { Dialog } from "radix-ui";
import { useState, type KeyboardEvent } from "react";

import { archiveApplication } from "@/components/application-lifecycle";
import { ScoreRing } from "@/components/score-ring";
import { toast } from "@/components/toast";
import { Button, buttonClassName } from "@/components/ui/button";
import { KEY_HINT, PHONE_ACTIONS, PHONE_SHEET } from "@/components/ui/phone-sheet";
import type { SentVia } from "@/generated/prisma/enums";
import type { AnswerItem } from "@/lib/answers";
import type { ApplyItem } from "@/lib/apply-queue";
import { copyText } from "@/lib/copy-text";

import { ReadyToSend } from "../applications/[id]/ready-to-send";
import type { GmailSender } from "../applications/[id]/send-with-gmail";
import { MarkAsSent } from "../applications/[id]/status-control";

// hunt: the apply session. The drafts ready to go out, one at a time: check
// the posting, open the employer's page, attach the PDFs, copy what the form
// asks for, then say "I applied". For a posting that wants an email, the
// email is right here, to send from the connected mailbox after a confirmation
// or from the user's own mail app. Nothing goes out without the user's click,
// and "I applied" only records what they did.
// Keys: L for later, O to open the posting, Esc to stop.

type Outcome = "applied" | "later" | "dropped";

/** How it went out, in the line that says what was recorded. */
const WAY: Partial<Record<SentVia, string>> = { EMAIL: " by email", PORTAL: " on their site or a job portal" };

/** What "I applied" records, in words: the user's own act, never hunt's. */
export function recordedLine(company: string, via?: SentVia): string {
  return `Recorded: you sent this to ${company.trim() || "the employer"} yourself${(via && WAY[via]) ?? ""}. hunt sent nothing.`;
}

/** What's said once an email went out from the mailbox on the user's "Send now". */
export function sentLine(company: string): string {
  return `Sent: your email went to ${company.trim() || "the employer"} from your mailbox, with your PDFs. hunt moved it to Sent, and replies will show in the Inbox.`;
}

export function ApplySession({
  items,
  start = 0,
  answers = [],
  aiReady = false,
  senders = {},
  onClose,
}: {
  /** The queue as it was when the session started; it doesn't shift while the page refreshes. */
  items: readonly ApplyItem[];
  /** Where in the queue to begin. */
  start?: number;
  /** The saved answers for forms, to copy into each one. */
  answers?: readonly AnswerItem[];
  /** With AI, a form's own questions can be pasted for draft answers. */
  aiReady?: boolean;
  /** Who each email would go out from; missing or null when only the mail app can send it. */
  senders?: Readonly<Record<string, GmailSender | null>>;
  onClose: () => void;
}) {
  const [index, setIndex] = useState(start);
  const [counts, setCounts] = useState<Record<Outcome, number>>({ applied: 0, later: 0, dropped: 0 });
  /** What the last "I applied" recorded, said once above the next application. */
  const [recorded, setRecorded] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const item = items[index] ?? null;

  const next = (outcome: Outcome, line: string | null = null) => {
    setCounts((current) => ({ ...current, [outcome]: current[outcome] + 1 }));
    setRecorded(line);
    setIndex((current) => current + 1);
  };

  const drop = async () => {
    if (!item || busy) return;
    setBusy(true);
    const archived = await archiveApplication(item.id, true);
    setBusy(false);
    if (archived) next("dropped");
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.altKey || event.ctrlKey || event.metaKey || event.repeat || !item) return;
    if (event.target instanceof HTMLElement && event.target.closest("input, textarea, select, [contenteditable], [role=menu], [role=alertdialog]")) return;
    const key = event.key.toLowerCase();
    if (key === "l") {
      event.preventDefault();
      next("later");
    } else if (key === "o" && (item.apply.url || item.postingUrl)) {
      event.preventDefault();
      // The employer's own page when a job source gave one, else the posting.
      window.open(item.apply.url || item.postingUrl, "_blank", "noopener,noreferrer");
    }
  };

  return (
    <Dialog.Root open onOpenChange={(open) => !open && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-black/40" />
        <Dialog.Content
          onKeyDown={onKeyDown}
          className={`fixed top-1/2 left-1/2 z-50 flex max-h-[calc(100vh-48px)] w-[min(720px,calc(100vw-32px))] -translate-x-1/2 -translate-y-1/2 flex-col gap-4 overflow-y-auto rounded-dialog border border-line-popover bg-card p-6 shadow-menu ${PHONE_SHEET}`}
        >
          <div className="flex items-baseline justify-between gap-4">
            <Dialog.Title className="font-serif text-[22px] leading-tight">Apply</Dialog.Title>
            <p className="text-meta text-muted" aria-live="polite">
              {item ? `${index + 1} of ${items.length}` : "Done"}
            </p>
          </div>
          <Dialog.Description className="text-meta text-muted">
            {item?.apply.way === "EMAIL"
              ? "This one asks for an email: send it from here or from your mail app. Nothing goes out until you press Send."
              : "Apply on the employer's own page, then come back and press “I applied”. hunt never fills in or sends anything there: “I applied” only records what you did."}
          </Dialog.Description>

          {recorded && (
            <p role="status" className="rounded-card bg-success/15 px-4 py-2.5 text-sm text-ink">
              {recorded}
            </p>
          )}

          {item ? (
            <article aria-label={[item.company, item.role].filter(Boolean).join(", ")} className="flex flex-col gap-4 border-t border-line pt-4">
              <div className="flex items-start gap-4">
                {item.fit && <ScoreRing hit={item.fit.hit} total={item.fit.total} size="lg" />}
                <div className="flex min-w-0 flex-col gap-0.5">
                  <h3 className="text-lg font-medium break-words text-ink">{item.role}</h3>
                  <p className="text-sm break-words text-muted">{[item.company, item.location].filter(Boolean).join(" · ")}</p>
                  <p className="text-meta text-muted">
                    {/* The day to apply by is with the posting's link below, where it can be set right. */}
                    {item.fit ? `${item.fit.hit} of ${item.fit.total} requirements covered` : "Requirements not checked"}
                  </p>
                </div>
              </div>

              <ReadyToSend
                key={item.id}
                inSession
                applicationId={item.id}
                postingUrl={item.postingUrl}
                apply={item.apply}
                basics={item.basics}
                hasResume={item.hasResume}
                hasLetter={item.hasLetter}
                onCopyLetter={async () => {
                  toast((await copyText(item.letter)) ? "Copied the letter, from the greeting to your name." : "That didn't copy. Open the application and copy it there.");
                }}
                safety={item.safety}
                employer={item.description.trim() ? { company: item.company, description: item.description, found: item.employer } : null}
                company={item.company}
                deadline={{ day: item.deadlineDay, text: item.deadline, soon: item.deadlineSoon }}
                answers={answers}
                before={item.before}
                aiReady={aiReady}
                email={item.email}
                files={item.files}
                sender={senders[item.id] ?? null}
                onEmailSent={() => next("applied", sentLine(item.company))}
              />

              <div className={`flex flex-wrap items-center gap-2 border-t border-line pt-4 ${PHONE_ACTIONS}`}>
                <MarkAsSent key={item.id} id={item.id} variant="primary" size="sm" label="I applied" way={item.apply.way} warning={item.safety?.verdict === "scam"} onSent={(via) => next("applied", recordedLine(item.company, via))} />
                <Button variant="secondary" size="sm" onClick={() => next("later")}>
                  Later <Key>L</Key>
                </Button>
                <Button variant="secondary" size="sm" aria-disabled={busy || undefined} onClick={() => void drop()}>
                  Won&apos;t apply
                </Button>
                <Link href={`/applications/${item.id}`} className={buttonClassName("text", "sm")}>
                  Open the application
                </Link>
                <Dialog.Close className={`${buttonClassName("text", "sm")} ml-auto`}>
                  Stop <Key>Esc</Key>
                </Dialog.Close>
              </div>
              <p className="text-meta text-muted">“Won&apos;t apply” archives the draft; it stays in Applications under Archived.</p>
            </article>
          ) : (
            <div className="flex flex-col gap-4 border-t border-line pt-4">
              <p className="text-sm">
                That&apos;s all of them. {counts.applied} sent by you, {counts.later} left for later, {counts.dropped} archived.
              </p>
              <Dialog.Close className={`${buttonClassName("primary", "sm")} self-start`}>Close</Dialog.Close>
            </div>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function Key({ children }: { children: string }) {
  return (
    <kbd aria-hidden="true" className={KEY_HINT}>
      {children}
    </kbd>
  );
}
