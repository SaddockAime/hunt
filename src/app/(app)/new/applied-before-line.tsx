"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { lookUpAppliedBefore } from "@/lib/apply-actions";

/**
 * hunt: "You applied to Ledgerly for Backend Engineer on 3 Oct 2026", before
 * a second application to the same company is written. Looked up once the
 * company is known, and again when its name is changed; nothing shows when
 * nothing was sent there.
 */
export function AppliedBeforeLine({ company }: { company: string }) {
  const name = company.trim();
  const [found, setFound] = useState<{ company: string; line: string; latestId: string | null } | null>(null);
  useEffect(() => {
    if (!name) return;
    let current = true;
    // Typing a name settles first.
    const timer = window.setTimeout(() => {
      void lookUpAppliedBefore({ company: name }).then((result) => {
        if (current && result.ok) setFound({ company: name, ...result.data });
      });
    }, 400);
    return () => {
      current = false;
      window.clearTimeout(timer);
    };
  }, [name]);

  if (!found || found.company !== name || !found.line) return null;
  return (
    <p role="note" className="rounded-card bg-track px-4 py-2.5 text-[13.5px] text-ink">
      {found.line}{" "}
      {found.latestId && (
        <Link href={`/applications/${found.latestId}`} target="_blank" className="text-link underline-offset-2 hover:underline">
          Open it<span className="sr-only"> (opens in a new tab)</span>
        </Link>
      )}{" "}
      <span className="text-muted">Make sure this isn&apos;t the same job twice.</span>
    </p>
  );
}
