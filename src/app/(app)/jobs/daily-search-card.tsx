"use client";

import Link from "next/link";
import { useState } from "react";

import { toast, toastResult } from "@/components/toast";
import { Toggle } from "@/components/ui/toggle";
import { useSafeTransition } from "@/hooks/use-safe-transition";
import type { SearchQuery } from "@/lib/job-search/search";

import { setDailySearch } from "./actions";

export type DailySearchView = { on: boolean; /** Drafts waiting for a yes. */ drafts: number };

/** The daily search's switch, on the Jobs screen, and the way to what it found. */
export function DailySearchCard({ view, query }: { view: DailySearchView; query: SearchQuery }) {
  const [on, setOn] = useState(view.on);
  const [pending, startTransition] = useSafeTransition();

  const change = (next: boolean) => {
    if (pending) return;
    setOn(next);
    startTransition(async () => {
      const result = toastResult(await setDailySearch({ on: next, query }));
      if (!result.ok) {
        setOn(!next);
        toast(result.error);
      }
    });
  };

  return (
    // One slim row, so the results below get the room. What it does is told on its own screen.
    <div className="flex flex-wrap items-center gap-x-5 gap-y-2 rounded-card border border-line-card bg-card px-4 py-2.5">
      <Toggle label="Look for me every day" className="flex-row-reverse gap-3" checked={on} onCheckedChange={change} />
      <p className="flex flex-wrap gap-x-5 gap-y-1 text-meta sm:ml-auto">
        <Link href="/agent" className="underline underline-offset-3">
          See what it found{view.drafts > 0 && ` (${view.drafts} ${view.drafts === 1 ? "draft" : "drafts"} waiting)`}
        </Link>
        <Link href="/settings?section=agent" className="text-muted underline underline-offset-3 hover:text-ink">
          Change what and when
        </Link>
      </p>
    </div>
  );
}
