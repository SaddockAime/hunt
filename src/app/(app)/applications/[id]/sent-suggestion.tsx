"use client";

import { useSafeTransition } from "@/hooks/use-safe-transition";

import { toastWithUndo } from "@/components/change-status";
import { toast } from "@/components/toast";
import { Button } from "@/components/ui/button";
import { ApplicationStatus, type SentVia } from "@/generated/prisma/enums";
import { answerSentSuggestion } from "@/lib/status-actions";
import { statusInfo } from "@/lib/status";

import { SentWayButton } from "./status-control";

/**
 * hunt: "an app says you sent this". The connector (Claude) can't mark an
 * application as sent: it can only say so, and the user answers here. Yes
 * records it as their own word, with how it went out; no drops it.
 */
export function SentSuggestion({ id, status }: { id: string; status: ApplicationStatus }) {
  const [pending, startTransition] = useSafeTransition();
  const answer = (accept: boolean, sentVia?: SentVia) =>
    startTransition(async () => {
      const result = await answerSentSuggestion({ id, accept, ...(sentVia ? { sentVia } : {}) });
      if (!result.ok) return void toast(result.error);
      toastWithUndo(result.toast, result.data.eventId);
    });
  const sent = status === ApplicationStatus.SENT;
  const label = statusInfo(status).label;
  return (
    <section aria-label="Did you send this application?" className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-line bg-warning-surface px-6 py-3">
      <p className="min-w-0 flex-1 basis-80 text-sm">
        <strong className="font-medium">An app connected to hunt (such as Claude) says {sent ? "you sent this application" : `this application is now at ${label}`}.</strong> Nothing has changed yet:
        only you can say it was sent.
      </p>
      <div className="flex flex-none gap-2">
        <SentWayButton variant="primary" disabled={pending} onChoose={(via) => answer(true, via)}>
          {sent ? "Yes, I sent it" : `Yes, move it to ${label}`}
        </SentWayButton>
        <Button variant="secondary" disabled={pending} onClick={() => answer(false)}>
          No, I didn’t
        </Button>
      </div>
    </section>
  );
}
