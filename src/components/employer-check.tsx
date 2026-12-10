"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { formatCalendarDate } from "@/lib/dates";
import { checkEmployerNow } from "@/lib/safety/actions";
import type { EmployerFindings } from "@/lib/safety/employer";

// hunt: "Check this employer", wherever a posting or an application is shown.
// A press reads the employer's own website and asks the public registry how
// old its web address is (src/lib/safety/employer.ts). The links under it are
// searches the user opens in their own browser: hunt sends nothing for those.

const FOUND_BY: Record<NonNullable<EmployerFindings["from"]>, string> = {
  email: "from the address the posting gives to write to",
  link: "from a link in the posting",
  posting: "the posting is on it",
};

const search = (words: string) => `https://duckduckgo.com/?q=${encodeURIComponent(words)}`;

/** Searches for the user's own browser: what others say about the employer. */
export function lookUpLinks(company: string): { label: string; href: string }[] {
  const name = company.trim();
  if (!name) return [];
  return [
    { label: `Search “${name}” with “scam”`, href: search(`"${name}" scam OR fraud`) },
    { label: "What people who worked there say", href: search(`"${name}" employee reviews`) },
    { label: "Who works there", href: search(`"${name}" site:linkedin.com/company`) },
  ];
}

const registered = (iso: string) => new Intl.DateTimeFormat("en-US", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(iso));

const external = "underline underline-offset-2 hover:text-ink";

export function EmployerCheck({
  company,
  url,
  description,
  initial = null,
  className,
}: {
  company: string;
  url: string;
  description: string;
  /** What was found for this employer in the last month, when the page already has it. */
  initial?: EmployerFindings | null;
  className?: string;
}) {
  const [findings, setFindings] = useState(initial);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async (again: boolean) => {
    if (pending) return;
    setPending(true);
    setError(null);
    const result = await checkEmployerNow({ company, url, description, again });
    setPending(false);
    if (result.ok) setFindings(result.data);
    else setError(result.error);
  };

  const links = lookUpLinks(company);
  const domain = findings?.site ? new URL(findings.site).hostname.replace(/^www\./, "") : "";

  return (
    <section aria-label="Employer check" className={cn("flex flex-col gap-3 rounded-card border border-line-card px-4 py-3 text-[13.5px]", className)}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <p className="font-medium text-ink">Check this employer</p>
        {findings ? (
          <p className="text-meta text-muted">
            Checked {formatCalendarDate(new Date(findings.checkedAt))} ·{" "}
            <button type="button" className={external} aria-disabled={pending || undefined} onClick={() => void run(true)}>
              {pending ? "Checking…" : "Check again"}
            </button>
          </p>
        ) : (
          <Button variant="secondary" size="sm" className="ml-auto" aria-disabled={pending || undefined} onClick={() => void run(false)}>
            {pending ? "Checking…" : "Check this employer"}
          </Button>
        )}
      </div>

      {!findings && (
        <p className="text-muted">
          hunt reads the employer&apos;s own website and asks the public registry how old its web address is. Nothing about you is sent.
        </p>
      )}
      {error && (
        <p role="alert" className="text-danger">
          {error}
        </p>
      )}

      {findings && (
        <div className="flex flex-col gap-2.5" role="status">
          {findings.reached === "none" ? (
            <p className="text-ink">
              <span className="text-warning">– </span>
              This posting leads to no website of the employer&apos;s own. Find it yourself, and look for this job on it, before you send anything.
            </p>
          ) : (
            <p className="text-ink">
              Website:{" "}
              <a href={findings.site} target="_blank" rel="noopener noreferrer" className={external}>
                {domain}
                <span className="sr-only"> (opens in a new tab)</span>
              </a>
              {findings.from && <span className="text-muted"> · {FOUND_BY[findings.from]}</span>}
            </p>
          )}
          {findings.reached === "refused" && <p className="text-muted">The site asks programs not to read it, so hunt left it alone. Open it yourself.</p>}

          {(findings.title || findings.description || findings.about) && (
            <div className="flex flex-col gap-1 border-l-2 border-line-card pl-3">
              <p className="text-meta text-muted">In the site&apos;s own words</p>
              {findings.title && <p className="font-medium text-ink">{findings.title}</p>}
              {findings.description && <p className="text-ink">{findings.description}</p>}
              {findings.about && findings.about !== findings.description && <p className="text-ink">{findings.about}</p>}
            </div>
          )}

          {findings.reached !== "none" && (
            <p className="text-muted">
              {findings.registeredAt
                ? `Web address registered in ${registered(findings.registeredAt)}.`
                : "The registry doesn't say when this web address was registered. That's common for country addresses, and no warning by itself."}
            </p>
          )}

          {findings.flags.length > 0 && (
            <ul className="flex flex-col gap-1.5">
              {findings.flags.map((flag) => (
                <li key={flag.code} className="flex gap-2.5 text-ink">
                  <span aria-hidden="true" className={cn("w-3 flex-none", flag.level === "good" ? "text-success" : flag.level === "danger" ? "text-danger" : "text-warning")}>
                    {flag.level === "good" ? "✓" : "–"}
                  </span>
                  <span className="sr-only">{flag.level === "good" ? "In its favour: " : "Warning: "}</span>
                  <span className="min-w-0">{flag.text}</span>
                </li>
              ))}
            </ul>
          )}

          {findings.emails.length > 0 && <p className="text-muted">Addresses on the site: {findings.emails.join(", ")}</p>}

          {findings.brief && (
            <div className="flex flex-col gap-1.5">
              <p className="text-meta text-muted">Summary by your AI model, from the posting and the site</p>
              <p className="text-ink">{findings.brief.summary}</p>
              {findings.brief.concerns.length > 0 && (
                <ul aria-label="What gives pause" className="flex flex-col gap-1">
                  {findings.brief.concerns.map((concern) => (
                    <li key={concern} className="flex gap-2.5 text-ink">
                      <span aria-hidden="true" className="w-3 flex-none text-warning">
                        –
                      </span>
                      <span className="min-w-0">{concern}</span>
                    </li>
                  ))}
                </ul>
              )}
              {findings.brief.questions.length > 0 && (
                <ul aria-label="Worth asking" className="flex flex-col gap-1">
                  {findings.brief.questions.map((question) => (
                    <li key={question} className="flex gap-2.5 text-ink">
                      <span aria-hidden="true" className="w-3 flex-none text-muted">
                        ?
                      </span>
                      <span className="min-w-0">{question}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
          <p className="text-meta text-muted">This shows what there is to see. It can&apos;t prove an employer is real.</p>
        </div>
      )}

      {links.length > 0 && (
        <p className="text-meta text-muted">
          Look them up yourself, in your own browser:{" "}
          {links.map((link, index) => (
            <span key={link.href}>
              {index > 0 && " · "}
              <a href={link.href} target="_blank" rel="noopener noreferrer" className={external}>
                {link.label}
                <span className="sr-only"> (opens in a new tab)</span>
              </a>
            </span>
          ))}
        </p>
      )}
    </section>
  );
}
