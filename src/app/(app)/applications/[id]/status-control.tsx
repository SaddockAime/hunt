"use client";

import { useOptimistic, useRef, useState } from "react";
import { useSafeTransition } from "@/hooks/use-safe-transition";

import { changeStatus } from "@/components/change-status";
import { Button, type ButtonProps } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { StatusDot } from "@/components/ui/status-dot";
import { ApplicationStatus, SentVia } from "@/generated/prisma/enums";
import { STATUSES, statusInfo } from "@/lib/status";

import { InterviewDate } from "./interview-date";

/** Mark as sent's choices (E29-7). Gmail sets its own when it sends. */
const SENT_WAYS: { value?: SentVia; label: string }[] = [
  { value: SentVia.EMAIL, label: "By email" },
  { value: SentVia.PORTAL, label: "On their site or a job portal" },
  { value: SentVia.OTHER, label: "Another way" },
  { label: "Just mark it as sent" },
];

/**
 * The status pill and its menu (APP-2), and the next interview's date while
 * it's in Interview (E9-9). The new status shows at once; the server's
 * answer (and its toast with Undo) follows. Moving to Interview asks for the
 * date once the menu has closed.
 */
export function StatusControl({
  id,
  status,
  interviewAt = null,
  timeZone,
}: {
  id: string;
  status: ApplicationStatus;
  interviewAt?: Date | null;
  timeZone?: string;
}) {
  const [shown, show] = useOptimistic(status);
  const [, startTransition] = useSafeTransition();
  const [interview, setInterview] = useState<"edit" | "ask" | null>(null);
  const askForDate = useRef(false);
  const { label } = statusInfo(shown);

  const move = (to: ApplicationStatus, sentVia?: SentVia) => {
    if (to === shown) return;
    askForDate.current = to === ApplicationStatus.INTERVIEW;
    startTransition(async () => {
      show(to);
      await (sentVia ? changeStatus(id, to, sentVia) : changeStatus(id, to));
    });
  };

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            aria-label={`Status: ${label}`}
            className="flex items-center gap-[9px] rounded-full border border-line-control bg-card px-3.5 py-[9px] text-sm font-medium hover:border-line-strong data-[state=open]:border-primary"
          >
            <StatusDot status={shown} />
            {label}
            <span aria-hidden="true" className="text-[10px] text-muted">
              ▼
            </span>
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          onCloseAutoFocus={(event) => {
            if (!askForDate.current) return;
            askForDate.current = false;
            event.preventDefault();
            setInterview("ask");
          }}
        >
          <DropdownMenuLabel>Move this application to</DropdownMenuLabel>
          <DropdownMenuRadioGroup value={shown} onValueChange={(value) => move(value as ApplicationStatus)}>
            {STATUSES.map((entry) => (
              <DropdownMenuRadioItem key={entry.value} value={entry.value}>
                <StatusDot status={entry.value} />
                {entry.label}
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuContent>
      </DropdownMenu>
      {shown === ApplicationStatus.INTERVIEW && (
        <InterviewDate
          id={id}
          at={interviewAt}
          timeZone={timeZone}
          open={interview !== null}
          asking={interview === "ask"}
          onOpenChange={(open) => setInterview(open ? "edit" : null)}
        />
      )}
    </>
  );
}

/**
 * A button that asks how the application went out before anything is
 * recorded: Mark as sent, the answer to an app's "sent" and the apply
 * session's "I applied" all ask the same way.
 */
export function SentWayButton({
  children,
  onChoose,
  way,
  ...button
}: Omit<ButtonProps, "onClick"> & {
  /** The way picked; none for "Just mark it as sent". */
  onChoose: (value?: SentVia) => void;
  /** hunt: how the posting asks for applications (apply-way.ts), so the matching choice comes first. */
  way?: "EMAIL" | "SITE" | "UNKNOWN";
}) {
  const ways = way === "SITE" ? [SENT_WAYS[1], SENT_WAYS[0], ...SENT_WAYS.slice(2)] : SENT_WAYS;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="secondary" {...button}>
          {children}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" overDialogs>
        <DropdownMenuLabel>How did you send it?</DropdownMenuLabel>
        {ways.map(({ value, label }) => (
          <DropdownMenuItem key={label} onSelect={() => onChoose(value)}>
            {label}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/**
 * "Mark as sent" while the application is a draft (E29-7), asking how it
 * went out, which is optional: the last item just marks it. With the email
 * since E30-2, where sending finishes.
 */
export function MarkAsSent({
  id,
  variant = "secondary",
  size,
  label = "Mark as sent",
  warning,
  onSent,
  way,
}: {
  id: string;
  variant?: "primary" | "secondary";
  size?: ButtonProps["size"];
  /** What the button says; "I applied" in the apply session. */
  label?: string;
  /** hunt: the posting shows signs of a scam (safety/rules.ts), so it asks before recording the send. */
  warning?: boolean;
  /** Once it's recorded as sent, with the way picked. */
  onSent?: (via?: SentVia) => void;
  /** hunt: how the posting asks for applications, so the matching way is the first choice. */
  way?: "EMAIL" | "SITE" | "UNKNOWN";
}) {
  const [, startTransition] = useSafeTransition();
  const trigger = useRef<HTMLButtonElement>(null);
  /** The way chosen, while the warning asks. */
  const [asking, setAsking] = useState<{ value?: SentVia } | null>(null);
  const mark = (value?: SentVia, acknowledgedScam = false) =>
    startTransition(async () => {
      const sent = acknowledgedScam
        ? await changeStatus(id, ApplicationStatus.SENT, value, { acknowledgedScam })
        : await (value ? changeStatus(id, ApplicationStatus.SENT, value) : changeStatus(id, ApplicationStatus.SENT));
      if (sent) onSent?.(value);
    });
  return (
    <>
      <SentWayButton ref={trigger} variant={variant} size={size} way={way} onChoose={(value) => (warning ? setAsking({ value }) : mark(value))}>
        {label}
      </SentWayButton>
      {warning && (
        <ConfirmDialog
          open={asking !== null}
          onOpenChange={(open) => !open && setAsking(null)}
          title="This posting looks like a scam"
          description="It asks for money, bank details or a code, which a real employer never does to hire you. If you sent your application anyway, don't pay anything or send documents."
          confirmLabel="I've checked, mark as sent"
          onConfirm={() => {
            mark(asking?.value, true);
            setAsking(null);
          }}
          returnFocusTo={trigger}
        />
      )}
    </>
  );
}
