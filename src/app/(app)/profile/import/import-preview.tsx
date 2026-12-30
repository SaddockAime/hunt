"use client";

import { useState, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { controlClassName } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import type { LanguageLevel } from "@/generated/prisma/enums";
import { citationText } from "@/lib/citation";
import { cn } from "@/lib/cn";
import { BASICS_FIELDS, formatDateRange, formatMonthYear, LANGUAGE_LEVELS, type BasicsField } from "@/lib/profile";
import { BASICS_LABELS, importCounts, type ImportedProfile } from "@/lib/profile-import";
import { NO_SPAN, spanIn, type Span } from "@/lib/resume-dates";

type ListKey = "skills" | "languages" | "experience" | "projects" | "education" | "certifications" | "publications" | "references";

/**
 * Everything read from the resume, with what couldn't be found in it marked,
 * to fix or leave out before any of it goes into the profile (hunt).
 */
export function ImportPreview({ profile, onChange }: { profile: ImportedProfile; onChange: (profile: ImportedProfile) => void }) {
  // The one part being edited, such as "experience:0".
  const [editing, setEditing] = useState<string | null>(null);
  // In the order of the Basics form, whatever order the model answered in.
  const basics = BASICS_FIELDS.flatMap((field): [BasicsField, string][] => (profile.basics[field] !== undefined ? [[field, profile.basics[field]]] : []));

  const remove = (key: ListKey, index: number) => {
    setEditing(null);
    onChange({ ...profile, [key]: profile[key].filter((_, at) => at !== index) });
  };
  // What's typed is the person's own, so what wasn't found in the file is no longer marked.
  const change = <K extends ListKey>(key: K, index: number, patch: Partial<ImportedProfile[K][number]>) =>
    onChange({ ...profile, [key]: profile[key].map((entry, at) => (at === index ? { ...entry, ...patch, ...("unverified" in entry ? { unverified: [] } : {}) } : entry)) });

  /** What each entry shares: its name for the buttons, whether it's open, and leaving it out. */
  const entryOf = (key: ListKey, index: number, name: string) => ({
    name: name || "this entry",
    open: editing === `${key}:${index}`,
    onToggle: () => setEditing(editing === `${key}:${index}` ? null : `${key}:${index}`),
    onRemove: () => remove(key, index),
  });

  return (
    <Card className="flex flex-col gap-7">
      <div className="flex flex-col gap-1">
        {/* Takes focus when the preview appears (E11-3). */}
        <h2 tabIndex={-1} className="font-serif text-section">
          Here&apos;s what your resume says
        </h2>
        <p className="text-meta text-muted">{importCounts(profile)}. Anything marked “check” isn&apos;t in the file word for word, or is missing something.</p>
        <p className="text-meta text-muted">Fix or remove anything that&apos;s wrong before you add it. You can change it all on your profile afterwards too.</p>
        {profile.experience.length === 0 && profile.education.length === 0 && (
          <p role="note" className="mt-2 rounded-card bg-warning-surface px-4 py-3 text-meta text-warning">
            No jobs or education were found. A CV is read best with headings such as “Experience” and “Education”. You can fill those in on your profile,
            or choose another file.
          </p>
        )}
      </div>

      {profile.leftOut.length > 0 && (
        <Section title="Left out">
          <p className="text-meta text-muted">The AI gave these, but the file doesn&apos;t say them, so they aren&apos;t kept:</p>
          <ul className="flex list-disc flex-col gap-1 pl-5 text-sm">
            {profile.leftOut.map((note) => (
              <li key={note}>{note}</li>
            ))}
          </ul>
        </Section>
      )}

      {basics.length > 0 && (
        <Section title="Basics">
          {editing === "basics" ? (
            <div className="grid gap-3 sm:grid-cols-2">
              {basics.map(([field, value]) =>
                field === "summary" ? (
                  <Area key={field} className="sm:col-span-2" label={BASICS_LABELS[field]} value={value} onChange={(summary) => onChange({ ...profile, basics: { ...profile.basics, summary } })} />
                ) : (
                  <Input key={field} label={BASICS_LABELS[field]} value={value} onChange={(event) => onChange({ ...profile, basics: { ...profile.basics, [field]: event.target.value } })} />
                ),
              )}
            </div>
          ) : (
            <dl className="grid grid-cols-[max-content_1fr] gap-x-6 gap-y-1.5 text-sm">
              {basics.map(([field, value]) => (
                <div key={field} className="contents">
                  <dt className="text-muted">{BASICS_LABELS[field]}</dt>
                  <dd className="whitespace-pre-line">{value}</dd>
                </div>
              ))}
            </dl>
          )}
          <div>
            <Button variant="text" size="sm" onClick={() => setEditing(editing === "basics" ? null : "basics")}>
              {editing === "basics" ? "Done" : "Edit basics"}
            </Button>
          </div>
        </Section>
      )}

      {profile.skills.length > 0 && (
        <Section title="Skills">
          <ul className="flex flex-wrap gap-2 text-sm">
            {profile.skills.map((skill, index) => (
              <li key={skill.name} className="flex items-center gap-1.5 rounded-full border border-line-field bg-input py-1 pr-1.5 pl-3">
                <span>
                  {skill.name}
                  {!skill.found && (
                    <>
                      {" "}
                      <Check>not in the file</Check>
                    </>
                  )}
                </span>
                <Cross label={`Remove ${skill.name}`} onClick={() => remove("skills", index)} />
              </li>
            ))}
          </ul>
        </Section>
      )}

      {profile.languages.length > 0 && (
        <Section title="Languages">
          <ul className="flex flex-col gap-2 text-sm">
            {profile.languages.map((language, index) => (
              <li key={language.name} className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span className="min-w-[96px]">{language.name}</span>
                <Select
                  aria-label={`Level of ${language.name}`}
                  value={language.level}
                  onChange={(event) => change("languages", index, { level: event.target.value as LanguageLevel, levelGiven: true })}
                >
                  {LANGUAGE_LEVELS.map(({ value, label }) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </Select>
                <Cross label={`Remove ${language.name}`} onClick={() => remove("languages", index)} />
                {!language.levelGiven && <span className="text-meta text-muted">No level given; choose yours.</span>}
              </li>
            ))}
          </ul>
        </Section>
      )}

      {profile.experience.length > 0 && (
        <Section title="Experience">
          {profile.experience.map((entry, index) => (
            <Entry
              key={index}
              {...entryOf("experience", index, entry.role || entry.company)}
              title={[entry.role, entry.company].filter(Boolean).join(" · ")}
              meta={[entry.volunteering ? "Volunteering" : "", entry.location, formatDateRange(entry)].filter(Boolean).join(" · ")}
              unverified={entry.unverified}
              missing={[entry.role ? "" : "job title", entry.company ? "" : "employer", dated(entry) ? "" : "dates"]}
              fields={
                <>
                  <Input label="Job title" value={entry.role} onChange={(event) => change("experience", index, { role: event.target.value })} />
                  <Input label="Employer" value={entry.company} onChange={(event) => change("experience", index, { company: event.target.value })} />
                  <Input label="Place" value={entry.location} onChange={(event) => change("experience", index, { location: event.target.value })} />
                  <Dates span={entry} onChange={(span) => change("experience", index, span)} />
                  <Area className="sm:col-span-2" label="What you did, one point a line" value={entry.bullets} onChange={(bullets) => change("experience", index, { bullets })} />
                </>
              }
            >
              {entry.descriptor && <p className="text-muted italic">{entry.descriptor}</p>}
              <Points text={entry.bullets} />
              {entry.skills.length > 0 && <p className="text-muted">Skills: {entry.skills.join(" · ")}</p>}
            </Entry>
          ))}
        </Section>
      )}

      {profile.projects.length > 0 && (
        <Section title="Projects">
          {profile.projects.map((entry, index) => (
            <Entry
              key={index}
              {...entryOf("projects", index, entry.name)}
              title={entry.name}
              meta={[entry.link, formatDateRange(entry)].filter(Boolean).join(" · ")}
              unverified={entry.unverified}
              missing={[entry.name ? "" : "name"]}
              fields={
                <>
                  <Input label="Name" value={entry.name} onChange={(event) => change("projects", index, { name: event.target.value })} />
                  <Input label="Link" value={entry.link} onChange={(event) => change("projects", index, { link: event.target.value })} />
                  <Area className="sm:col-span-2" label="About it, one point a line" value={entry.bullets} onChange={(bullets) => change("projects", index, { bullets })} />
                </>
              }
            >
              <Points text={entry.bullets} />
              {entry.skills.length > 0 && <p className="text-muted">Skills: {entry.skills.join(" · ")}</p>}
            </Entry>
          ))}
        </Section>
      )}

      {profile.education.length > 0 && (
        <Section title="Education">
          {profile.education.map((entry, index) => (
            <Entry
              key={index}
              {...entryOf("education", index, entry.degree || entry.school)}
              title={[entry.degree, entry.school].filter(Boolean).join(" · ")}
              meta={formatDateRange(entry)}
              unverified={entry.unverified}
              missing={[entry.degree ? "" : "qualification", entry.school ? "" : "school"]}
              fields={
                <>
                  <Input label="Qualification" value={entry.degree} onChange={(event) => change("education", index, { degree: event.target.value })} />
                  <Input label="School" value={entry.school} onChange={(event) => change("education", index, { school: event.target.value })} />
                  <Dates span={entry} onChange={(span) => change("education", index, span)} />
                </>
              }
            >
              {entry.notes && <p>{entry.notes}</p>}
            </Entry>
          ))}
        </Section>
      )}

      {profile.certifications.length > 0 && (
        <Section title="Certifications">
          {profile.certifications.map((entry, index) => (
            <Entry
              key={index}
              {...entryOf("certifications", index, entry.name)}
              title={[entry.name, entry.issuer].filter(Boolean).join(" · ")}
              meta={formatMonthYear(entry.year, entry.month)}
              unverified={entry.unverified}
              missing={[entry.name ? "" : "name"]}
              fields={
                <>
                  <Input label="Name" value={entry.name} onChange={(event) => change("certifications", index, { name: event.target.value })} />
                  <Input label="Issued by" value={entry.issuer} onChange={(event) => change("certifications", index, { issuer: event.target.value })} />
                </>
              }
            >
              {(entry.credentialId || entry.link) && <p>{[entry.credentialId, entry.link].filter(Boolean).join(" · ")}</p>}
            </Entry>
          ))}
        </Section>
      )}

      {profile.publications.length > 0 && (
        <Section title="Publications">
          {profile.publications.map((entry, index) => (
            <Entry
              key={index}
              {...entryOf("publications", index, "this publication")}
              title={citationText(entry.citation)}
              meta={entry.link}
              unverified={entry.unverified}
              missing={[]}
              fields={<Area className="sm:col-span-2" label="Citation" value={entry.citation} onChange={(citation) => change("publications", index, { citation })} />}
            />
          ))}
        </Section>
      )}

      {profile.references.length > 0 && (
        <Section title="References">
          {profile.references.map((entry, index) => (
            <Entry
              key={index}
              {...entryOf("references", index, entry.name)}
              title={entry.name}
              meta={[entry.relation, entry.company, entry.email, entry.phone].filter(Boolean).join(" · ")}
              unverified={entry.unverified}
              missing={[entry.name ? "" : "name", entry.email || entry.phone ? "" : "contact"]}
              fields={(
                [
                  ["name", "Name"],
                  ["relation", "Their position"],
                  ["company", "Where they work"],
                  ["email", "Email"],
                  ["phone", "Phone"],
                ] as const
              ).map(([field, label]) => (
                <Input key={field} label={label} value={entry[field]} onChange={(event) => change("references", index, { [field]: event.target.value })} />
              ))}
            />
          ))}
        </Section>
      )}
    </Card>
  );
}

const dated = (span: Span) => span.startYear !== null || span.endYear !== null;

/** The dates as one line ("Jan 2020 - Present"), read as they're typed. */
function Dates({ span, onChange }: { span: Span; onChange: (span: Span) => void }) {
  const [text, setText] = useState(() => formatDateRange(span));
  return (
    <Input
      label="Dates"
      placeholder="Jan 2020 - Present"
      hint={text.trim() && !spanIn(text) ? "Give a month and year, such as Mar 2021 - Dec 2023." : undefined}
      value={text}
      onChange={(event) => {
        setText(event.target.value);
        const { startYear, startMonth, endYear, endMonth, current } = spanIn(event.target.value)?.span ?? NO_SPAN;
        onChange({ startYear, startMonth, endYear, endMonth, current });
      }}
    />
  );
}

function Area({ label, value, onChange, className }: { label: string; value: string; onChange: (value: string) => void; className?: string }) {
  return (
    <label className={cn("flex flex-col gap-[7px] text-label text-muted", className)}>
      {label}
      <textarea rows={4} value={value} onChange={(event) => onChange(event.target.value)} className={cn(controlClassName, "px-3 py-2 text-sm leading-[1.5] text-ink")} />
    </label>
  );
}

function Points({ text }: { text: string }) {
  if (!text) return null;
  return (
    <ul className="list-disc pl-5">
      {text.split("\n").map((line, index) => (
        <li key={index}>{line}</li>
      ))}
    </ul>
  );
}

function Cross({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button type="button" aria-label={label} onClick={onClick} className="flex size-5 cursor-pointer items-center justify-center rounded-full text-muted hover:bg-track hover:text-ink">
      <span aria-hidden="true">×</span>
    </button>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3 border-t border-line pt-5">
      <h3 className="text-[15px] font-medium">{title}</h3>
      {children}
    </section>
  );
}

function Entry({
  name,
  title,
  meta,
  unverified,
  missing,
  open,
  onToggle,
  onRemove,
  fields,
  children,
}: {
  /** What its buttons call it. */
  name: string;
  title: string;
  meta: string;
  unverified: string[];
  /** What it lacks, each marked; "" for what it has. */
  missing: string[];
  open: boolean;
  onToggle: () => void;
  onRemove: () => void;
  fields: ReactNode;
  children?: ReactNode;
}) {
  const lacks = missing.filter(Boolean);
  return (
    <div className="flex flex-col gap-1.5 text-sm">
      <p className="font-medium">
        {title}
        {unverified.length > 0 && (
          <>
            {" "}
            <Check>{unverified.map((word) => `“${word}”`).join(" and ")} not in the file</Check>
          </>
        )}
      </p>
      {meta && <p className="text-meta text-muted tabular-nums">{meta}</p>}
      {lacks.length > 0 && <p className="text-meta text-warning">Check: no {lacks.join(", no ")}.</p>}
      {open ? <div className="grid gap-3 py-1 sm:grid-cols-2">{fields}</div> : children}
      <div className="flex gap-3">
        <Button variant="text" size="sm" aria-label={open ? `Done editing ${name}` : `Edit ${name}`} onClick={onToggle}>
          {open ? "Done" : "Edit"}
        </Button>
        <Button variant="text" size="sm" aria-label={`Remove ${name}`} onClick={onRemove}>
          Remove
        </Button>
      </div>
    </div>
  );
}

/** "check": something the model returned that the file's text doesn't contain. */
function Check({ children }: { children: ReactNode }) {
  return (
    <span className="ml-2 rounded-full bg-warning-surface px-2 py-0.5 text-xs font-normal text-warning">
      check<span className="sr-only">: {children}</span>
    </span>
  );
}
