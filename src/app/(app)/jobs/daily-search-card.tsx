"use client";

import Link from "next/link";
import { useState } from "react";

import { toast, toastResult } from "@/components/toast";
import { Card } from "@/components/ui/card";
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
    <Card className="flex flex-col gap-3">
      <Toggle
        label="Look for me every day"
        description="hunt searches once a day, scores what's new against your profile and keeps the best for you. It never applies or sends anything."
        checked={on}
        onCheckedChange={change}
      />
      <p className="flex flex-wrap gap-x-5 gap-y-1 text-meta">
        <Link href="/agent" className="underline underline-offset-3">
          See what it found{view.drafts > 0 && ` (${view.drafts} ${view.drafts === 1 ? "draft" : "drafts"} waiting)`}
        </Link>
        <Link href="/settings?section=agent" className="text-muted underline underline-offset-3 hover:text-ink">
          Change what and when
        </Link>
      </p>
    </Card>
  );
}
