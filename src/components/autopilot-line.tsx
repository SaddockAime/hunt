"use client";

import { Bot } from "lucide-react";
import { useRouter } from "next/navigation";
import type { ReactNode } from "react";

import { toastResult } from "@/components/toast";
import { Button } from "@/components/ui/button";
import { useSafeTransition } from "@/hooks/use-safe-transition";
import { letAutopilotSend, retryAutopilotSend, sendAutopilotNow, showAutopilotForm, stopAutopilotSend } from "@/lib/autopilot/actions";
import type { AutopilotState } from "@/lib/autopilot/data";
import { cn } from "@/lib/cn";

type Result = Parameters<typeof toastResult>[0];

/** "14:32", in the browser's time; the server's first drawing may differ by its zone. */
const time = (iso: string) => new Date(iso).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });

/**
 * hunt: where an application stands with autopilot, in a line, with what the user can do about it:
 * stop a waiting send or send it now, finish a form it left, let it try again, or let it send a draft.
 */
export function AutopilotLine({
  applicationId,
  state,
  about,
  className,
}: {
  applicationId: string;
  state: AutopilotState;
  /** Which application, for screen readers, where a list has a Stop for each. */
  about?: string;
  className?: string;
}) {
  const router = useRouter();
  const [pending, startTransition] = useSafeTransition();
  const run = (work: () => Promise<Result>) =>
    startTransition(async () => {
      if (toastResult(await work()).ok) router.refresh();
    });
  const button = (label: string, work: () => Promise<Result>, variant: "secondary" | "text" = "secondary") => (
    <Button size="sm" variant={variant} aria-disabled={pending || undefined} onClick={() => !pending && run(work)}>
      {label}
      {about && <span className="sr-only">: {about}</span>}
    </Button>
  );
  const input = { id: applicationId };

  let text: ReactNode;
  let actions: ReactNode = null;
  let tone = "text-muted";
  switch (state.state) {
    case "queued":
      text = (
        <>
          Autopilot sends it at <span suppressHydrationWarning>{time(state.sendAt)}</span>.
        </>
      );
      actions = (
        <>
          {button("Stop", () => stopAutopilotSend(input))}
          {button("Send now", () => sendAutopilotNow(input), "text")}
        </>
      );
      break;
    case "sending":
      text = "Autopilot is sending it now.";
      break;
    case "sent":
      text = (
        <>
          Autopilot sent it at <span suppressHydrationWarning>{time(state.at)}</span>
          {state.report.site ? ` on ${state.report.site}` : ""}.
        </>
      );
      tone = "text-success";
      break;
    case "needs-you":
      tone = "text-warning";
      text = (
        <>
          Needs you: {state.reason}
          {state.report.filled.length > 0 && <span className="block text-muted">Filled in: {state.report.filled.join(", ")}.</span>}
        </>
      );
      actions = (
        <>
          {state.report.kept && button("Finish it yourself", () => showAutopilotForm(input))}
          {!state.report.maybeSent && button("Let autopilot try again", () => retryAutopilotSend(input), "text")}
        </>
      );
      break;
    case "stopped":
      text = `Autopilot won't send it: ${state.reason}`;
      actions = button("Let autopilot try again", () => retryAutopilotSend(input), "text");
      break;
    case "skipped":
      text = state.ask ? state.why : `Autopilot leaves it to you: ${state.why}`;
      if (state.ask) actions = button("Let autopilot send it", () => letAutopilotSend(input));
      break;
    case "eligible":
      text = "Autopilot will queue it within half a minute.";
      break;
  }

  return (
    <div className={cn("flex flex-wrap items-center gap-x-3 gap-y-1.5 text-meta", className)}>
      <p className={cn("flex min-w-0 flex-1 basis-60 items-start gap-1.5", tone)}>
        <Bot size={14} aria-hidden="true" className="mt-0.5 shrink-0" />
        <span>{text}</span>
      </p>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}
