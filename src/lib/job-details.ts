import { DocumentKind } from "@/generated/prisma/enums";
import { SIGN_OFF_UNIT, type Unit } from "@/lib/application-data";
import type { DocumentLabels } from "@/lib/document-labels";
import { addressParts, isFrameUnit } from "@/lib/letter-frame";

// hunt: the job's company, role and place can be corrected after an
// application is made, and its letter and email follow.

export type JobDetails = { company: string; role: string; location: string };

export const applicationTitle = ({ company, role }: { company: string; role: string }) =>
  [role, company].filter(Boolean).join(" · ") || "Untitled application";

/** `to` wherever `from` is written as whole words. */
function renameIn(text: string, from: string, to: string): string {
  if (!from || !to || from === to) return text;
  const escaped = from.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return text.replace(new RegExp(`(?<![\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}])`, "gu"), () => to);
}

/**
 * Changes the letter and email in place so they name the job as it is now.
 * A name that's also in the person's own work history (`own`: their job
 * titles and employers) is left as written in the text, so a past job is
 * never renamed; the letter's address and greeting still follow.
 */
export function renameJob(
  documents: Partial<Record<DocumentKind, Unit[]>>,
  before: JobDetails,
  after: JobDetails,
  { labels, own }: { labels: DocumentLabels; own: readonly string[] },
): void {
  const mine = new Set(own.map((name) => name.trim().toLowerCase()));
  const renames = (["company", "role"] as const)
    .filter((key) => !mine.has(before[key].trim().toLowerCase()))
    .map((key) => [before[key].trim(), after[key].trim()] as const);
  const renamed = (text: string) => renames.reduce((result, [from, to]) => renameIn(result, from, to), text);

  const was = addressParts(before.company, before.location, labels);
  const now = addressParts(after.company, after.location, labels);
  for (const unit of documents[DocumentKind.COVER_LETTER] ?? []) {
    if (unit.id === "recipient") {
      unit.text = unit.text === was.recipient ? now.recipient : renameIn(renameIn(unit.text, before.company, after.company), before.location, after.location);
    } else if (unit.id === "greeting") {
      unit.text = unit.text === was.greeting ? now.greeting : renameIn(unit.text, before.company, after.company);
    } else if (!isFrameUnit(unit.id) && unit.id !== SIGN_OFF_UNIT) {
      unit.text = renamed(unit.text);
    }
  }
  for (const unit of documents[DocumentKind.EMAIL] ?? []) {
    if (unit.id !== "to") unit.text = renamed(unit.text);
  }
}
