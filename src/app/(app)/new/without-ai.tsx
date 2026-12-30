"use client";

import { useEffect, useMemo, useState } from "react";

import { toastResult } from "@/components/toast";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { controlClassName } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/cn";
import { LETTER_BLANKS } from "@/lib/letter-template";
import { readPostingDetails } from "@/lib/posting-details";

import { AppliedBeforeLine } from "./applied-before-line";
import { loadLetterTemplate, makeWithoutAi } from "./actions";
import { EmployerCheck } from "@/components/employer-check";
import { SafetyNotice } from "@/components/safety-notice";
import { checkPosting } from "@/lib/safety/rules";

// hunt: "Without AI": a Draft application from the base resume and a cover
// letter template with blanks, filled in for this job. Free and instant;
// nothing goes to an AI. The template is kept for the next one.

export function WithoutAi({
  from,
  initial,
  onMade,
  onCancel,
}: {
  /** What the paste step has: the posting, its link, the profile, and where it was started from. */
  from: { posting: string; postingUrl: string; profileId?: string; postingId: string | null };
  initial: { company: string; role: string };
  onMade: (applicationId: string) => void;
  onCancel: () => void;
}) {
  // What the posting plainly says starts the boxes, until something is typed in them.
  const read = useMemo(() => readPostingDetails(from.posting), [from.posting]);
  const [typedCompany, setCompany] = useState<string | null>(null);
  const [typedRole, setRole] = useState<string | null>(null);
  const [typedLocation, setLocation] = useState<string | null>(null);
  const company = typedCompany ?? (initial.company || read.company);
  const role = typedRole ?? (initial.role || read.role);
  const location = typedLocation ?? read.location;
  const [template, setTemplate] = useState<string | null>(null);
  const [making, setMaking] = useState(false);

  useEffect(() => {
    void loadLetterTemplate({}).then((result) => setTemplate(result.ok ? result.data : ""));
  }, []);

  const ready = template !== null && Boolean(company.trim() || role.trim());
  // hunt: what to look at before making anything for it (safety/rules.ts).
  const safety = useMemo(
    () => (from.posting.trim() ? checkPosting({ title: role, company, description: from.posting, url: from.postingUrl }) : null),
    [from.posting, from.postingUrl, role, company],
  );
  const make = async () => {
    if (making || !ready) return;
    setMaking(true);
    const result = toastResult(await makeWithoutAi({ ...from, company, role, location, template: template ?? "" }));
    setMaking(false);
    if (result.ok) onMade(result.data);
  };

  return (
    <Card className="flex flex-col gap-5" role="form" aria-label="Without AI">
      <div className="flex flex-col gap-1">
        <h2 className="text-field font-medium">Make it without AI</h2>
        <p className="text-meta text-muted">
          Uses your base resume as it is, and your cover letter template below with its blanks filled in for this job. It&apos;s free and instant, and nothing
          goes to an AI. You can change every part afterwards.
        </p>
      </div>
      {safety && safety.flags.some((flag) => flag.level !== "good") && <SafetyNotice check={safety} />}
      {safety && <EmployerCheck company={company} url={from.postingUrl} description={from.posting} />}
      <AppliedBeforeLine company={company} />
      <div className="grid gap-4 sm:grid-cols-3">
        <Input label="Company" value={company} onChange={(event) => setCompany(event.target.value)} />
        <Input label="Role" value={role} onChange={(event) => setRole(event.target.value)} />
        <Input label="Location" value={location} onChange={(event) => setLocation(event.target.value)} />
      </div>
      <div className="flex flex-col gap-[7px]">
        <label htmlFor="letter-template" className="text-label text-muted">
          Cover letter template
        </label>
        <textarea
          id="letter-template"
          rows={10}
          value={template ?? "Loading…"}
          disabled={template === null}
          onChange={(event) => setTemplate(event.target.value)}
          aria-describedby="letter-template-hint"
          className={cn(controlClassName, "min-h-[220px] px-3 py-2.5 leading-[1.6]")}
        />
        <p id="letter-template-hint" className="text-meta text-muted">
          Blanks hunt fills in: {LETTER_BLANKS.map((blank) => `{${blank}}`).join(", ")}. Leave a blank line between paragraphs. Your greeting, name and the date are
          added for you. What you change here is kept for next time.
        </p>
      </div>
      <div className="flex flex-wrap items-center justify-end gap-3">
        <Button variant="text" onClick={onCancel}>
          Cancel
        </Button>
        <Button aria-disabled={making || !ready || undefined} onClick={() => void make()}>
          {making ? "Making…" : "Make the application"}
        </Button>
      </div>
    </Card>
  );
}
