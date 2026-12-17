"use client";

import { Check, ChevronRight } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { useSafeTransition } from "@/hooks/use-safe-transition";

import { toastResult } from "@/components/toast";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import type { GetStartedItem } from "@/lib/get-started";

import { hideGetStarted } from "./actions";

/**
 * hunt: the dashboard's Get started list. Each step links to where it's
 * done and ticks itself once it is; the optional ones say so. Hidden for good
 * with "Hide this list"; Help keeps the same steps.
 */
export function GetStartedCard({ items, done }: { items: readonly GetStartedItem[]; done: number }) {
  const [hidden, setHidden] = useState(false);
  const [pending, startTransition] = useSafeTransition();
  if (hidden) return null;
  const hide = () =>
    startTransition(async () => {
      if (toastResult(await hideGetStarted({})).ok) setHidden(true);
    });
  return (
    <section aria-labelledby="get-started-heading" className="flex flex-col gap-4 rounded-panel border border-line-card bg-card p-6 md:p-7">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h2 id="get-started-heading" className="font-serif text-section">
            Get started
          </h2>
          <p className="text-meta text-muted">
            {done} of {items.length} done. Each step ticks itself once it&apos;s done.
          </p>
        </div>
        <Button variant="text" size="sm" onClick={hide} disabled={pending}>
          Hide this list
        </Button>
      </div>
      <div aria-hidden="true" className="h-1.5 overflow-hidden rounded-full bg-track">
        <div className="h-full rounded-full bg-success" style={{ width: `${Math.round((done / items.length) * 100)}%` }} />
      </div>
      <ul className="grid grid-cols-1 gap-2 @min-[900px]:grid-cols-2">
        {items.map((item) => (
          <li key={item.id}>
            <Link
              href={item.href}
              className={cn(
                "flex min-h-14 items-center gap-3 rounded-card border border-line-card px-4 py-3 hover:bg-hover",
                item.done && "bg-surface",
              )}
            >
              <span
                aria-hidden="true"
                className={cn("grid size-6 flex-none place-items-center rounded-full border", item.done ? "border-success bg-success text-on-primary" : "border-line-control")}
              >
                {item.done && <Check size={14} strokeWidth={3} />}
              </span>
              <span className="flex min-w-0 flex-1 flex-col">
                <span className={cn("text-control font-medium", item.done ? "text-muted" : "text-ink")}>
                  {item.title}
                  {item.optional && " "}
                  {item.optional && <span className="font-normal text-muted">(optional)</span>}
                </span>
                <span className="text-meta text-muted">{item.done ? "Done." : item.why}</span>
              </span>
              <span className="sr-only">{item.done ? ", done" : ", not done yet"}</span>
              <ChevronRight size={16} aria-hidden="true" className="flex-none text-muted" />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
