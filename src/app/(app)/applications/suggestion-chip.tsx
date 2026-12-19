"use client";

import { useRouter } from "next/navigation";

import { changeStatus, toastWithUndo } from "@/components/change-status";
import { toast } from "@/components/toast";
import { buttonClassName } from "@/components/ui/button";
import { ApplicationStatus } from "@/generated/prisma/enums";
import { useSafeTransition } from "@/hooks/use-safe-transition";
import { applySuggestedStatus } from "@/lib/google/actions";
import type { ApplicationRow } from "@/lib/applications-data";
import { cn } from "@/lib/cn";
import { statusInfo } from "@/lib/status";

/**
 * What hunt offers for an application, on its card and in its row: move it
 * where the employer's mail points (the AI's reading, so it asks), or close
 * it after a long silence. One click, with Undo; nothing happens without it.
 */
export function SuggestionChip({ row, className }: { row: Pick<ApplicationRow, "id" | "role" | "company" | "suggestion">; className?: string }) {
  const router = useRouter();
  const [pending, startTransition] = useSafeTransition();
  const { suggestion } = row;
  if (!suggestion) return null;
  const what = [row.role, row.company].filter(Boolean).join(", ");
  // The card's own link covers it, and a drag starts on a press: these buttons are just buttons.
  const stay = (event: React.SyntheticEvent) => event.stopPropagation();
  const grab = { onMouseDown: stay, onTouchStart: stay, onKeyDown: stay };
  const button = "relative z-10 flex-none";

  const answer = (accept: boolean) =>
    startTransition(async () => {
      if (suggestion.kind !== "mail") return;
      const result = await applySuggestedStatus({ emailId: suggestion.emailId, accept });
      if (!result.ok) return void toast(result.error);
      toastWithUndo(result.toast, result.data.eventId);
      router.refresh();
    });
  const close = () =>
    startTransition(async () => {
      if (await changeStatus(row.id, ApplicationStatus.REJECTED)) router.refresh();
    });

  if (suggestion.kind === "mail") {
    const label = statusInfo(suggestion.status).label;
    return (
      <div className={cn("flex flex-wrap items-center gap-x-2 gap-y-1.5 rounded-[8px] bg-track px-2.5 py-2 text-xs", className)}>
        <span className="min-w-0 flex-1 basis-24 text-pretty">Their mail suggests {label}.</span>
        <button type="button" disabled={pending} {...grab} onClick={() => answer(true)} className={buttonClassName("secondary", "sm", button)}>
          Move to {label} <span className="sr-only">for {what}</span>
        </button>
        <button type="button" disabled={pending} {...grab} onClick={() => answer(false)} className={buttonClassName("text", "sm", button)}>
          Not now <span className="sr-only">for {what}</span>
        </button>
      </div>
    );
  }
  return (
    <div className={cn("flex flex-wrap items-center gap-x-2 gap-y-1.5 rounded-[8px] bg-track px-2.5 py-2 text-xs", className)}>
      <span className="min-w-0 flex-1 basis-24 text-pretty">No news for {suggestion.days} days.</span>
      <button type="button" disabled={pending} {...grab} onClick={close} className={buttonClassName("text", "sm", button)}>
        Close as no reply <span className="sr-only">for {what}</span>
      </button>
    </div>
  );
}
