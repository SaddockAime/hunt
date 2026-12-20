"use client";

import { useRouter } from "next/navigation";
import { Dialog } from "radix-ui";
import { useRef, useState, type FormEvent } from "react";

import { toast, toastResult } from "@/components/toast";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { deleteApplication } from "@/lib/application-actions";

import { duplicateSet, turnIntoApplication } from "./actions";

/**
 * A set of documents' actions in its page bar: "Use for an application", which
 * moves it to the board as a Draft (asking for the employer first), and a "⋯"
 * menu with Duplicate and Delete.
 */
export function SetActions({ id, company, writing }: { id: string; company: string; writing: boolean }) {
  const router = useRouter();
  const [using, setUsing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [employer, setEmployer] = useState(company);
  const trigger = useRef<HTMLButtonElement>(null);

  const duplicate = async () => {
    const result = toastResult(await duplicateSet({ id }));
    if (result.ok) {
      toast("Made a copy.");
      router.push(`/documents/${result.data}`);
    }
  };

  const use = async () => {
    setBusy(true);
    const result = toastResult(await turnIntoApplication({ id, company: employer }));
    setBusy(false);
    if (!result.ok) return;
    toast("It's a Draft application now. The letter was written for no employer in particular: write it again on the application if you want it for this one.");
    router.push(`/applications/${id}`);
  };

  return (
    <>
      <Button variant="secondary" aria-disabled={writing || undefined} title={writing ? "Wait until it's written" : undefined} onClick={() => !writing && setUsing(true)}>
        Use for an application
      </Button>
      <DropdownMenu>
        <DropdownMenuTrigger
          ref={trigger}
          aria-label="More actions"
          className="grid size-[38px] place-items-center rounded-control border border-line-control text-muted hover:border-line-strong hover:text-ink data-[state=open]:border-primary data-[state=open]:text-ink"
        >
          <span aria-hidden="true" className="text-base leading-none">
            ⋯
          </span>
        </DropdownMenuTrigger>
        <DropdownMenuContent className="min-w-[180px]">
          <DropdownMenuItem onSelect={() => void duplicate()}>Duplicate</DropdownMenuItem>
          <DropdownMenuItem onSelect={() => setDeleting(true)} className="text-danger data-highlighted:text-error-strong">
            Delete…
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <Dialog.Root open={using} onOpenChange={setUsing}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-40 bg-black/40" />
          <Dialog.Content
            aria-describedby={undefined}
            className="fixed top-1/2 left-1/2 z-50 flex max-h-[calc(100vh-32px)] w-[min(480px,calc(100vw-32px))] -translate-x-1/2 -translate-y-1/2 flex-col gap-5 overflow-y-auto rounded-dialog border border-line-popover bg-card p-6 shadow-menu focus:outline-none"
          >
            <Dialog.Title className="font-serif text-[22px] leading-tight">Use for an application</Dialog.Title>
            <form
              className="flex flex-col gap-5"
              onSubmit={(event: FormEvent) => {
                event.preventDefault();
                if (!busy) void use();
              }}
            >
              <p className="text-label text-pretty text-muted">
                It leaves Documents and starts as a Draft on your board, with this resume and cover letter. Nothing is sent: you do that yourself, from the application.
              </p>
              <Input label="Employer (optional)" value={employer} onChange={(event) => setEmployer(event.target.value)} maxLength={200} autoFocus />
              <div className="flex flex-wrap justify-end gap-2.5">
                <Button type="button" variant="secondary" onClick={() => setUsing(false)}>
                  Cancel
                </Button>
                <Button type="submit" aria-disabled={busy || undefined}>
                  {busy ? "Moving…" : "Make it an application"}
                </Button>
              </div>
            </form>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>

      <ConfirmDialog
        open={deleting}
        onOpenChange={setDeleting}
        title="Delete this set?"
        description="Its resume and cover letter, the chat and their history go with it. This can't be undone."
        confirmLabel="Delete set"
        returnFocusTo={trigger}
        onConfirm={async () => {
          const result = await deleteApplication({ id });
          if (!result.ok) return toast(result.error);
          toast("Set deleted.");
          router.push("/documents");
        }}
      />
    </>
  );
}
