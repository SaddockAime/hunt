"use client";

import { useState } from "react";

import { SegmentedControl } from "@/components/ui/segmented-control";
import type { Working, WorkingRow } from "@/lib/dashboard";

// hunt: "What's working". The applications sent in the period, counted by
// where the job was found, who started the application and how it went out,
// each with how many heard back and reached an interview: where the effort
// pays off, in plain counts.

type View = keyof Working;

const VIEWS: { value: View; label: string; heading: string }[] = [
  { value: "bySource", label: "Where you found it", heading: "Found on" },
  { value: "byOrigin", label: "Who started it", heading: "Started" },
  { value: "byWay", label: "How you sent it", heading: "Sent" },
];

const share = (part: number, whole: number) => (whole > 0 ? `${Math.round((part / whole) * 100)}%` : "");

export function WorkingCard({ working }: { working: Working }) {
  const [view, setView] = useState<View>("bySource");
  const rows: WorkingRow[] = working[view];
  const { heading } = VIEWS.find((entry) => entry.value === view)!;
  return (
    <section aria-labelledby="working-heading" className="flex flex-col gap-5 rounded-panel border border-line-card bg-card p-7">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex flex-col gap-1">
          <h2 id="working-heading" className="font-serif text-section">
            What&apos;s working
          </h2>
          <p className="text-control text-muted">Of the applications you sent, how many heard back and reached an interview.</p>
        </div>
        <SegmentedControl<View> aria-label="Count by" size="sm" options={VIEWS.map(({ value, label }) => ({ value, label }))} value={view} onValueChange={setView} />
      </div>
      {rows.length === 0 ? (
        <p className="text-sm text-muted">Nothing sent in this period yet.</p>
      ) : (
        // Scrolls sideways on a phone; focusable, so the keyboard can scroll it too.
        <div role="region" aria-label="Replies and interviews, in numbers" tabIndex={0} className="overflow-x-auto">
          <table className="w-full min-w-[420px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-line text-label text-muted">
                <th scope="col" className="py-2 pr-4 font-normal">
                  {heading}
                </th>
                <th scope="col" className="w-[72px] py-2 pr-4 text-right font-normal">
                  Sent
                </th>
                <th scope="col" className="w-[124px] py-2 pr-4 text-right font-normal">
                  Heard back
                </th>
                <th scope="col" className="w-[124px] py-2 text-right font-normal">
                  Interviews
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.label} className="border-b border-line last:border-b-0">
                  <th scope="row" className="py-2.5 pr-4 font-medium break-words">
                    {row.label}
                  </th>
                  <td className="py-2.5 pr-4 text-right tabular-nums">{row.sent}</td>
                  <td className="py-2.5 pr-4 text-right tabular-nums">
                    {row.heardBack} <span className="text-muted">{share(row.heardBack, row.sent)}</span>
                  </td>
                  <td className="py-2.5 text-right tabular-nums">
                    {row.interviews} <span className="text-muted">{share(row.interviews, row.sent)}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="text-meta text-muted">Counted like the funnel: “heard back” is everything that moved past Sent. With only a few applications, a difference here can be chance.</p>
    </section>
  );
}
