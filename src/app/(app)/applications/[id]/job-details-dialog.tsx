"use client";

import { Dialog } from "radix-ui";
import { useState, type RefObject } from "react";

import { toast, toastResult } from "@/components/toast";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { JobDetails } from "@/lib/job-details";

import { saveJobDetails } from "./actions";

/** "Edit job details…": the company, role and location, corrected by hand. */
export function JobDetailsDialog({
  id,
  details,
  onClose,
  returnFocusTo,
}: {
  id: string;
  details: JobDetails;
  onClose: () => void;
  /** The menu button it was opened from. */
  returnFocusTo: RefObject<HTMLElement | null>;
}) {
  const [company, setCompany] = useState(details.company);
  const [role, setRole] = useState(details.role);
  const [location, setLocation] = useState(details.location);
  const [saving, setSaving] = useState(false);
  const save = async () => {
    if (saving) return;
    setSaving(true);
    const result = toastResult(await saveJobDetails({ id, company, role, location }));
    setSaving(false);
    if (!result.ok) return;
    toast("Saved. Read the letter and email again before you send them.");
    onClose();
  };

  return (
    <Dialog.Root open onOpenChange={(open) => !open && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-black/40" />
        <Dialog.Content
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            returnFocusTo.current?.focus();
          }}
          className="fixed top-1/2 left-1/2 z-50 flex max-h-[calc(100vh-48px)] w-[min(480px,calc(100vw-32px))] -translate-x-1/2 -translate-y-1/2 flex-col gap-4 overflow-y-auto rounded-dialog border border-line-popover bg-card p-6 shadow-menu"
        >
          <Dialog.Title className="font-serif text-[22px] leading-tight">Job details</Dialog.Title>
          <Dialog.Description className="text-meta text-muted">The cover letter and email follow, unless you already sent this application.</Dialog.Description>
          <form
            className="flex flex-col gap-4"
            onSubmit={(event) => {
              event.preventDefault();
              void save();
            }}
          >
            <Input label="Company" value={company} maxLength={200} onChange={(event) => setCompany(event.target.value)} />
            <Input label="Role" value={role} maxLength={200} onChange={(event) => setRole(event.target.value)} />
            <Input label="Location" value={location} maxLength={200} onChange={(event) => setLocation(event.target.value)} />
            <div className="flex justify-end gap-2">
              <Dialog.Close asChild>
                <Button variant="secondary">Cancel</Button>
              </Dialog.Close>
              <Button type="submit" aria-disabled={saving || undefined}>
                Save
              </Button>
            </div>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
