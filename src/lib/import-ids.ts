import { randomUUID } from "node:crypto";

import type { DossierExport } from "@/lib/data-export";

// Ids are unique across the whole database, and an export file carries the
// ones its rows had, perhaps another account's on this same server. So an
// import gives every row a new one.

/** The rows kept inside another row in the file. */
const NESTED = ["items", "events", "record", "documents", "versions", "messages", "notes", "facts", "knownGaps", "interviews", "offer"];

/** The ids of these rows and the rows inside them. */
function collect(rows: unknown, ids: Set<string>): void {
  for (const row of [rows].flat()) {
    if (!row || typeof row !== "object") continue;
    const { id } = row as { id?: unknown };
    if (typeof id === "string") ids.add(id);
    for (const key of NESTED) collect((row as Record<string, unknown>)[key], ids);
  }
}

/** A document part or section named after the row it shows, e.g. "experience:<id>". */
const NAMED_AFTER = /^(experience|project|education|certification|publication|custom(?:-entry|-line|-inline)?):(.+)$/;

const renamed = (name: string, ids: ReadonlyMap<string, string>) => name.replace(NAMED_AFTER, (whole, kind: string, id: string) => (ids.has(id) ? `${kind}:${ids.get(id)}` : whole));

/** A copy of `value` with every id, and everything that points at one, replaced. */
function replaced(value: unknown, ids: ReadonlyMap<string, string>): unknown {
  if (Array.isArray(value)) return value.map((entry) => replaced(entry, ids));
  if (typeof value === "string") return renamed(value, ids);
  if (!value || typeof value !== "object" || value instanceof Date) return value;
  return Object.fromEntries(
    Object.entries(value).map(([key, entry]) => {
      const pointsAtRows = key === "id" || /Ids?$/.test(key);
      if (pointsAtRows && typeof entry === "string") return [key, ids.get(entry) ?? renamed(entry, ids)];
      if (pointsAtRows && Array.isArray(entry)) return [key, entry.map((id) => ids.get(id as string) ?? renamed(id as string, ids))];
      return [renamed(key, ids), replaced(entry, ids)];
    }),
  );
}

export function withNewIds(data: DossierExport): DossierExport {
  const old = new Set<string>();
  const { profile, settings } = data;
  for (const rows of [
    data.profiles,
    ...Object.values(profile),
    data.themes,
    data.applications,
    data.postings,
    data.searches,
    data.postingFinds,
    data.agentCandidates,
    data.agentSearches,
    data.agentCandidateSearches,
  ]) {
    collect(rows, old);
  }
  // The new ids sort as the old ones did: a role's skills are listed by id.
  const fresh = Array.from(old, () => randomUUID()).sort();
  const ids = new Map<string, string>([...old].sort().map((id, index) => [id, fresh[index]]));
  const next = replaced(data, ids) as DossierExport;
  // The open profile is a setting, so its id sits in a value.
  next.settings = settings.map((setting) => (setting.key === "openProfileId" ? { ...setting, value: ids.get(setting.value) ?? setting.value } : setting));
  return next;
}
