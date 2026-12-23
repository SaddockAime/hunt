"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useSafeTransition } from "@/hooks/use-safe-transition";

import { PageHeader } from "@/components/page-header";
import { SafetyTag } from "@/components/safety-notice";
import { toastResult } from "@/components/toast";
import { Button, buttonClassName } from "@/components/ui/button";
import type { ApplyItem, ApplyQueue } from "@/lib/apply-queue";
import { cn } from "@/lib/cn";

import { approveAgentDraft } from "../agent/actions";
import type { GmailSender } from "../applications/[id]/send-with-gmail";
import { AutopilotLine } from "@/components/autopilot-line";
import type { AutopilotState } from "@/lib/autopilot/data";

import { ApplySession } from "./apply-session";

// hunt: To apply. The drafts the user approved, the soonest closing date
// first, and above them the job agent's drafts that still wait for a yes.
// "Start applying" goes through them one at a time (apply-session.tsx).

const card = "flex flex-col rounded-panel border border-line-card bg-card px-6 pt-[22px] pb-3.5";
const row = "flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-line py-[13px]";

const name = (item: { company: string; role: string }) => [item.company, item.role].filter(Boolean).join(", ");

export function ApplyScreen({
  queue,
  aiReady = false,
  senders = {},
  autopilot = null,
}: {
  queue: ApplyQueue;
  /** With AI, a form's own questions can be pasted in the session for draft answers. */
  aiReady?: boolean;
  /** Who each email would go out from, when a mailbox or Gmail can send; missing or null when only the mail app can. */
  senders?: Readonly<Record<string, GmailSender | null>>;
  /** hunt: where each draft stands with autopilot, while it's on or something of its waits. */
  autopilot?: { on: boolean; states: Readonly<Record<string, AutopilotState>> } | null;
}) {
  const router = useRouter();
  const [pending, startTransition] = useSafeTransition();
  /** The session's queue, as it was when it started, and where it begins. */
  const [session, setSession] = useState<{ items: readonly ApplyItem[]; start: number } | null>(null);

  const approve = (candidateId: string) =>
    startTransition(async () => {
      if (toastResult(await approveAgentDraft({ candidateId })).ok) router.refresh();
    });
  const begin = (start = 0) => setSession({ items: queue.ready, start });

  return (
    <>
      <PageHeader
        title="To apply"
        description={
          autopilot?.on
            ? "The drafts you've approved, the soonest closing date first. Autopilot sends the ones it may, each after a wait you can stop; the rest are yours to send."
            : "The drafts you've approved, the soonest closing date first. Apply the way each posting asks, by email or on the employer's own page, and say so here. Nothing goes out without your click."
        }
        actions={
          <Button aria-disabled={queue.ready.length === 0 || undefined} onClick={() => queue.ready.length > 0 && begin()}>
            Start applying
          </Button>
        }
      />
      <div className="flex max-w-[860px] flex-col gap-6 px-4 md:px-10 pb-16">
        {queue.waiting.length > 0 && (
          <section aria-labelledby="apply-waiting" className={card}>
            <div className="flex flex-col gap-1 pb-3">
              <h2 id="apply-waiting" className="font-serif text-section">
                Waiting for your yes
              </h2>
              <p className="text-meta text-muted">The job agent prepared these. Nothing happens with one until you approve it, and approving sends nothing.</p>
            </div>
            <ul>
              {queue.waiting.map((draft) => (
                <li key={draft.candidateId} className={row}>
                  <div className="flex min-w-0 flex-1 basis-60 flex-col gap-0.5">
                    <p className="truncate text-field">
                      <span className="font-medium">{draft.company || draft.role}</span>
                      {draft.company && <span className="text-muted"> · {draft.role}</span>}
                    </p>
                    <p className="flex flex-wrap items-center gap-2 text-meta text-muted">
                      Drafted {draft.draftedOn}
                      {draft.safety && <SafetyTag verdict={draft.safety.verdict} />}
                    </p>
                  </div>
                  <Link href={`/applications/${draft.applicationId}`} className={buttonClassName("secondary", "sm")}>
                    Review <span className="sr-only">{name(draft)}</span>
                  </Link>
                  <Button size="sm" aria-disabled={pending || undefined} onClick={() => !pending && approve(draft.candidateId)}>
                    Approve <span className="sr-only">{name(draft)}</span>
                  </Button>
                </li>
              ))}
            </ul>
          </section>
        )}

        <section aria-labelledby="apply-ready" className={card}>
          <div className="flex items-baseline justify-between gap-3 pb-3">
            <h2 id="apply-ready" className="font-serif text-section">
              Ready to apply
            </h2>
            {queue.ready.length > 0 && <span className="text-meta text-muted">{queue.ready.length} waiting</span>}
          </div>
          {queue.ready.length === 0 ? (
            <p className="border-t border-line py-5 text-sm text-muted">
              Nothing is waiting to go out. Find work in{" "}
              <Link href="/jobs" className="text-link underline-offset-2 hover:underline">
                Positions
              </Link>
              , or start a{" "}
              <Link href="/new?fresh=1" className="text-link underline-offset-2 hover:underline">
                new application
              </Link>
              .
            </p>
          ) : (
            <ul>
              {queue.ready.map((item, index) => (
                <li key={item.id} className={row}>
                  <div className="flex min-w-0 flex-1 basis-60 flex-col gap-0.5">
                    <p className="truncate text-field">
                      <span className="font-medium">{item.company || item.role}</span>
                      {item.company && <span className="text-muted"> · {item.role}</span>}
                    </p>
                    <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-meta text-muted">
                      <span className={cn(item.deadlineSoon && "text-warning")}>{item.deadline ?? "No closing date"}</span>
                      {item.fit && <span>· {item.fit.hit} of {item.fit.total} covered</span>}
                      {item.approvedOn && <span>· Approved {item.approvedOn}</span>}
                      {item.safety && <SafetyTag verdict={item.safety.verdict} />}
                    </p>
                  </div>
                  <Link href={`/applications/${item.id}`} className={buttonClassName("text", "sm")}>
                    Open <span className="sr-only">{name(item)}</span>
                  </Link>
                  <Button variant="secondary" size="sm" onClick={() => begin(index)}>
                    Apply <span className="sr-only">to {name(item)}</span>
                  </Button>
                  {autopilot?.states[item.id] && <AutopilotLine applicationId={item.id} state={autopilot.states[item.id]} about={name(item)} className="basis-full" />}
                </li>
              ))}
            </ul>
          )}
          {queue.unwritten > 0 && (
            <p className="border-t border-line pt-3.5 text-meta text-muted">
              {queue.unwritten === 1 ? "One more draft has" : `${queue.unwritten} more drafts have`} no resume or cover letter yet, so {queue.unwritten === 1 ? "it isn't" : "they aren't"} listed.{" "}
              <Link href="/applications?status=draft" className="underline underline-offset-2 hover:text-ink">
                See your drafts
              </Link>
            </p>
          )}
        </section>
      </div>
      {session && (
        <ApplySession
          items={session.items}
          start={session.start}
          answers={queue.answers}
          aiReady={aiReady}
          senders={senders}
          onClose={() => {
            setSession(null);
            router.refresh();
          }}
        />
      )}
    </>
  );
}
