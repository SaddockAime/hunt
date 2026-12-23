import Link from "next/link";

import { AutopilotLine } from "@/components/autopilot-line";
import type { AutopilotEntry } from "@/lib/autopilot/data";

const name = (entry: AutopilotEntry) => [entry.company, entry.title].filter(Boolean).join(", ");

/** hunt: autopilot's day on the dashboard: what it sent today, what waits to go, and what waits for the user. */
export function AutopilotCard({ on, sent, waiting, needsYou }: { on: boolean; sent: readonly AutopilotEntry[]; waiting: readonly AutopilotEntry[]; needsYou: readonly AutopilotEntry[] }) {
  const groups = [
    { title: "Needs you", entries: needsYou },
    { title: "Waiting to go", entries: waiting },
    { title: "Sent today", entries: sent },
  ].filter((group) => group.entries.length > 0);
  return (
    <section aria-labelledby="autopilot-heading" className="flex flex-col gap-3 rounded-panel border border-line-card bg-card px-6 py-5">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <h2 id="autopilot-heading" className="font-serif text-section">
          Autopilot today
        </h2>
        <Link href="/settings?section=agent" className="text-meta text-muted underline underline-offset-2 hover:text-ink">
          {on ? "Autopilot settings" : "Autopilot is off"}
        </Link>
      </div>
      {groups.length === 0 ? (
        <p className="text-sm text-muted">Nothing yet today. It sends what you approve on To apply, each after a wait you can stop.</p>
      ) : (
        groups.map((group) => (
          <div key={group.title} className="flex flex-col gap-2">
            <h3 className="text-meta font-medium text-ink">{group.title}</h3>
            <ul className="flex flex-col">
              {group.entries.map((entry) => (
                <li key={entry.applicationId} className="flex flex-col gap-1 border-t border-line py-2.5">
                  <Link href={`/applications/${entry.applicationId}`} className="text-field font-medium text-ink hover:underline">
                    {name(entry)}
                  </Link>
                  <AutopilotLine applicationId={entry.applicationId} state={entry.state} about={name(entry)} />
                </li>
              ))}
            </ul>
          </div>
        ))
      )}
    </section>
  );
}
