"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";

import { PageHeader } from "@/components/page-header";
import { toast, toastResult } from "@/components/toast";
import { Button, buttonClassName } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { useSafeTransition } from "@/hooks/use-safe-transition";
import { deleteApplication } from "@/lib/application-actions";
import { updatedAgo } from "@/lib/applications-list";
import type { SetRow } from "@/lib/document-sets";
import type { DocumentsToWrite } from "@/lib/settings";
import type { Tone } from "@/generated/prisma/enums";

import { duplicateSet } from "./actions";
import { NewSetForm } from "./new-set-form";

// hunt: Documents. A resume and cover letter made for a kind of role, saved
// here until the user wants them. They aren't applications: the board, the
// dashboard and reminders never show them, and nothing is sent from here.

type Row = Omit<SetRow, "updatedAt"> & { updatedAt: string };

const card = "flex flex-col rounded-panel border border-line-card bg-card";

export function DocumentsScreen({
  sets,
  profiles,
  defaultProfileId,
  defaultTone,
  defaultWrite,
  docLanguage,
  template,
  aiReady,
}: {
  sets: Row[];
  profiles: readonly { id: string; name: string }[];
  defaultProfileId: string;
  defaultTone: Tone;
  defaultWrite: DocumentsToWrite;
  docLanguage: string | null;
  template: string;
  aiReady: boolean;
}) {
  const [making, setMaking] = useState(sets.length === 0);
  return (
    <>
      <PageHeader
        title="Documents"
        description="A resume and cover letter for a kind of role, made from your profile and saved here. They aren't applications: nothing is tracked or sent from this page."
        actions={
          !making && (
            <Button onClick={() => setMaking(true)}>
              New set
            </Button>
          )
        }
      />
      <div className="flex max-w-[860px] flex-col gap-6 px-4 md:px-10 pb-16">
        {making && (
          <NewSetForm
            profiles={profiles}
            defaultProfileId={defaultProfileId}
            defaultTone={defaultTone}
            defaultWrite={defaultWrite}
            docLanguage={docLanguage}
            template={template}
            aiReady={aiReady}
            onCancel={sets.length > 0 ? () => setMaking(false) : undefined}
          />
        )}
        {sets.length > 0 && (
          <section aria-labelledby="documents-saved" className={`${card} px-6 pt-[22px] pb-3.5`}>
            <h2 id="documents-saved" className="pb-3 font-serif text-section">
              Saved sets
            </h2>
            <ul>
              {sets.map((set) => (
                <SetItem key={set.id} set={set} />
              ))}
            </ul>
          </section>
        )}
        {sets.length === 0 && !making && <p className="text-meta text-muted">Nothing here yet.</p>}
      </div>
    </>
  );
}

function SetItem({ set }: { set: Row }) {
  const router = useRouter();
  const [pending, startTransition] = useSafeTransition();
  const [deleting, setDeleting] = useState(false);
  const deleteButton = useRef<HTMLButtonElement>(null);
  const what = set.role.trim() || set.title;
  const parts = [set.resume && "Resume", set.letter && "Cover letter"].filter(Boolean).join(" · ");
  const meta = [parts || (set.writing ? "" : "No documents yet"), set.profile, set.language, `Changed ${updatedAgo(new Date(set.updatedAt)).toLowerCase()}`].filter(Boolean).join(" · ");

  const duplicate = () =>
    startTransition(async () => {
      const result = toastResult(await duplicateSet({ id: set.id }));
      if (result.ok) router.push(`/documents/${result.data}`);
    });

  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-line py-[13px]">
      <div className="flex min-w-0 flex-1 basis-60 flex-col gap-0.5">
        <p className="truncate text-field">
          <Link href={`/documents/${set.id}`} className="font-medium text-ink underline-offset-2 hover:underline">
            {what}
          </Link>
          {set.company && <span className="text-muted"> · {set.company}</span>}
        </p>
        <p className="text-meta text-muted">
          {set.writing && <span className="mr-2 rounded-full bg-track px-2 py-0.5">Writing…</span>}
          {meta}
        </p>
      </div>
      <Link href={`/documents/${set.id}`} className={buttonClassName("secondary", "sm")}>
        Open <span className="sr-only">{what}</span>
      </Link>
      <Button variant="text" size="sm" aria-disabled={pending || undefined} onClick={() => !pending && duplicate()}>
        Duplicate <span className="sr-only">{what}</span>
      </Button>
      <Button ref={deleteButton} variant="text" size="sm" onClick={() => setDeleting(true)}>
        Delete <span className="sr-only">{what}</span>
      </Button>
      <ConfirmDialog
        open={deleting}
        onOpenChange={setDeleting}
        title="Delete this set?"
        description="Its resume and cover letter, the chat and their history go with it. This can't be undone."
        confirmLabel="Delete set"
        returnFocusTo={deleteButton}
        onConfirm={async () => {
          const result = await deleteApplication({ id: set.id });
          if (!result.ok) return toast(result.error);
          toast("Set deleted.");
          router.refresh();
        }}
      />
    </li>
  );
}
