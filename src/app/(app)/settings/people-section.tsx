"use client";

import { useState, type FormEvent } from "react";

import { toast, toastResult } from "@/components/toast";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Input } from "@/components/ui/input";
import { Toggle } from "@/components/ui/toggle";
import { useSafeTransition } from "@/hooks/use-safe-transition";
import type { ActionResult } from "@/lib/action";
import { copyText } from "@/lib/copy-text";

import { deleteAccountOf, makeInvite, passwordLink, removeInvite, setAccountAdmin, setAccountOff, setSignUpOpen } from "./people-actions";
import { SettingsSectionIntro } from "./settings-screen";

export type PeopleView = {
  signUpOpen: boolean;
  invites: { code: string; note: string; usesLeft: number; expires: string | null }[];
  accounts: { id: string; email: string; admin: boolean; off: boolean; you: boolean; applications: number; seen: string | null }[];
};

/** Settings → People: invite codes, open sign-up, and the accounts on this copy. */
export function PeopleSection({ view }: { view: PeopleView }) {
  const [link, setLink] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<PeopleView["accounts"][number] | null>(null);
  const [note, setNote] = useState("");
  const [uses, setUses] = useState("1");
  const [pending, startTransition] = useSafeTransition();

  const run = <T,>(action: () => Promise<ActionResult<T>>, then?: (data: T) => void) =>
    startTransition(async () => {
      const result = toastResult(await action());
      if (result.ok) then?.(result.data);
    });

  const invite = (event: FormEvent) => {
    event.preventDefault();
    run(() => makeInvite({ note, uses: Number(uses) || 1, days: 30 }), (data) => {
      setLink(data.link);
      setNote("");
    });
  };

  return (
    <>
      <SettingsSectionIntro title="People">
        Who can use this copy of hunt. What people enter is theirs: this screen shows only their email, when they were last here and how many
        applications they track.
      </SettingsSectionIntro>

      <Card className="flex flex-col gap-4">
        <Toggle
          label="Anyone can create an account"
          description="Off, an account takes an invite code."
          checked={view.signUpOpen}
          onCheckedChange={(open) => run(() => setSignUpOpen({ open }))}
        />
        <form onSubmit={invite} className="flex flex-wrap items-end gap-3">
          <Input label="Who it's for" value={note} onChange={(event) => setNote(event.target.value)} className="w-56" />
          <Input label="How many accounts" inputMode="numeric" value={uses} onChange={(event) => setUses(event.target.value)} className="w-36" />
          <Button type="submit" size="sm" disabled={pending}>
            Make an invite link
          </Button>
        </form>
        {link && (
          <div className="flex flex-wrap items-center gap-3">
            <code className="font-mono text-label break-all">{link}</code>
            <Button variant="secondary" size="sm" onClick={async () => toast((await copyText(link)) ? "Copied." : "That didn't copy. Select it instead.")}>
              Copy
            </Button>
          </div>
        )}
        {view.invites.length > 0 && (
          <ul aria-label="Invites" className="flex flex-col">
            {view.invites.map((entry) => (
              <li key={entry.code} className="flex flex-wrap items-center gap-3 border-t border-line py-2 text-control">
                <code className="font-mono text-label">{entry.code}</code>
                <span className="min-w-0 flex-1 text-muted">
                  {[entry.note, `${entry.usesLeft} left`, entry.expires && `until ${entry.expires}`].filter(Boolean).join(" · ")}
                </span>
                <Button variant="text" size="sm" onClick={() => run(() => removeInvite({ code: entry.code }))}>
                  Remove
                </Button>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card className="flex flex-col">
        <ul aria-label="Accounts" className="flex flex-col">
          {view.accounts.map((entry) => (
            <li key={entry.id} className="flex flex-col gap-2 border-t border-line py-3 first:border-t-0">
              <p className="text-control font-medium break-all">
                {entry.email}
                {entry.you && " (you)"}
              </p>
              <p className="text-meta text-muted">
                {[entry.admin && "Admin", entry.off && "Turned off", `${entry.applications} applications`, entry.seen ? `last here ${entry.seen}` : "never signed in"]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
              {!entry.you && (
                <div className="flex flex-wrap gap-2">
                  <Button variant="secondary" size="sm" onClick={() => run(() => passwordLink({ id: entry.id }), (data) => setLink(data.link))}>
                    Password link
                  </Button>
                  <Button variant="secondary" size="sm" onClick={() => run(() => setAccountOff({ id: entry.id, off: !entry.off }))}>
                    {entry.off ? "Turn on" : "Turn off"}
                  </Button>
                  <Button variant="secondary" size="sm" onClick={() => run(() => setAccountAdmin({ id: entry.id, admin: !entry.admin }))}>
                    {entry.admin ? "Remove admin" : "Make admin"}
                  </Button>
                  <Button variant="danger-outline" size="sm" onClick={() => setDeleting(entry)}>
                    Delete…
                  </Button>
                </div>
              )}
            </li>
          ))}
        </ul>
      </Card>

      {deleting && (
        <ConfirmDialog
          open
          onOpenChange={(open) => !open && setDeleting(null)}
          title={`Delete ${deleting.email}?`}
          description="Their profile, applications, documents and settings are removed from this server. This can't be undone."
          confirmLabel="Delete the account"
          onConfirm={() => run(() => deleteAccountOf({ id: deleting.id }))}
        />
      )}
    </>
  );
}
