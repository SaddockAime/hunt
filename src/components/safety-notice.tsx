import { RowTag } from "@/components/listing";
import { cn } from "@/lib/cn";
import { SAFETY_ADVICE, SAFETY_VERDICT_LABEL, type SafetyCheck, type SafetyVerdict } from "@/lib/safety/rules";

// hunt: what the safety check found in a posting (src/lib/safety/rules.ts),
// wherever a posting or an application is shown.

/** A row's warning: nothing when the check found no reason to stop. */
export function SafetyTag({ verdict }: { verdict: SafetyVerdict }) {
  if (verdict === "clear") return null;
  return <RowTag tone={verdict === "scam" ? "danger" : "warning"}>{verdict === "scam" ? SAFETY_VERDICT_LABEL.scam : "Check first"}</RowTag>;
}

/** The verdict, what to do about it, and each sign with the posting's own words. */
export function SafetyNotice({ check, className }: { check: SafetyCheck; className?: string }) {
  const { verdict, flags } = check;
  return (
    <section
      aria-label="Safety check"
      className={cn(
        "flex flex-col gap-2 rounded-card px-4 py-3 text-[13.5px]",
        verdict === "scam" ? "border border-danger-line bg-danger-surface" : verdict === "check" ? "bg-warning-surface" : "border border-line-card",
        className,
      )}
    >
      <p className={cn("font-medium", verdict === "scam" ? "text-danger" : verdict === "check" ? "text-warning" : "text-ink")}>
        {SAFETY_VERDICT_LABEL[verdict]}
        <span className="font-normal text-muted"> · {SAFETY_ADVICE[verdict]}</span>
      </p>
      {flags.length > 0 && (
        <ul className="flex flex-col gap-1.5">
          {flags.map((flag) => (
            <li key={flag.code} className="flex gap-2.5 text-ink">
              <span aria-hidden="true" className={cn("w-3 flex-none", flag.level === "good" ? "text-success" : flag.level === "danger" ? "text-danger" : "text-warning")}>
                {flag.level === "good" ? "✓" : "–"}
              </span>
              <span className="sr-only">{flag.level === "good" ? "In its favour: " : "Warning: "}</span>
              <span className="min-w-0">
                {flag.text}
                {flag.quote && <span className="block text-meta text-muted">“{flag.quote}”</span>}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
