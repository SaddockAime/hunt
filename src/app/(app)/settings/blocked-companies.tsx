"use client";

import { useState } from "react";

import { toastResult } from "@/components/toast";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { neverShowCompany, showCompanyAgain } from "@/lib/safety/actions";

/**
 * hunt: Settings → Job search → the companies never shown (safety/blocked.ts).
 * One is added here by name, or with "Never show this company" on a posting.
 */
export function BlockedCompanies({ initial }: { initial: readonly { id: string; name: string }[] }) {
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);

  const add = async () => {
    if (busy || !name.trim()) return;
    setBusy(true);
    const result = toastResult(await neverShowCompany({ name }));
    setBusy(false);
    if (result.ok) setName("");
  };

  return (
    <Card className="flex flex-col gap-3">
      <div className="flex flex-col gap-0.5">
        <h3 className="text-field font-medium">Companies you never want to see</h3>
        <p className="text-meta text-muted">
          Their postings are dismissed as they arrive, in Positions and for the job agent. A name is matched however it&apos;s written: “Acme Ltd” and “ACME”
          are one.
        </p>
      </div>
      {initial.length > 0 ? (
        <ul aria-label="Blocked companies" className="flex flex-col divide-y divide-line">
          {initial.map((company) => (
            <li key={company.id} className="flex items-center gap-3 py-2 text-sm">
              <span className="min-w-0 flex-1 break-words text-ink">{company.name}</span>
              <Button variant="text" size="sm" aria-label={`Unblock ${company.name}`} onClick={() => void showCompanyAgain({ id: company.id }).then(toastResult)}>
                Unblock
              </Button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-meta text-muted">None yet.</p>
      )}
      <form
        className="flex flex-wrap items-end gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          void add();
        }}
      >
        <div className="min-w-[220px] flex-1">
          <Input label="Block a company by name" value={name} maxLength={300} onChange={(event) => setName(event.target.value)} />
        </div>
        <Button type="submit" variant="secondary" aria-disabled={busy || !name.trim() || undefined}>
          {busy ? "Blocking…" : "Block"}
        </Button>
      </form>
    </Card>
  );
}
