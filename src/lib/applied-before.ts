import "server-only";

import { formatCalendarDate } from "@/lib/dates";
import { companyKey } from "@/lib/dedupe";
import { prisma } from "@/lib/prisma";

// hunt: "You applied to {company} for {role} on {date}". Before a second
// application goes to the same employer, the first is shown: the same job
// sent twice looks careless, and a different one is worth mentioning. Matched
// on the company's name as postings are (companyKey), over every application
// the user has sent, archived ones too.

/** An application already sent to the same company. */
export type AppliedBefore = { id: string; role: string; /** "3 Oct 2026". */ on: string };

/**
 * What was already sent to each of these companies, newest first, by
 * companyKey. `exclude` leaves out the applications being looked at.
 */
export async function loadAppliedBefore(companies: readonly string[], exclude: readonly string[] = []): Promise<Map<string, AppliedBefore[]>> {
  const keys = new Set(companies.map(companyKey).filter(Boolean));
  const found = new Map<string, AppliedBefore[]>();
  if (keys.size === 0) return found;
  const sent = await prisma.application.findMany({
    where: { sentAt: { not: null }, company: { not: "" }, id: { notIn: [...exclude] } },
    select: { id: true, company: true, role: true, title: true, sentAt: true },
    orderBy: { sentAt: "desc" },
  });
  for (const application of sent) {
    const key = companyKey(application.company);
    if (!keys.has(key)) continue;
    // The day it was sent, as the record keeps it.
    const on = formatCalendarDate(new Date(`${application.sentAt!.toISOString().slice(0, 10)}T00:00:00Z`));
    found.set(key, [...(found.get(key) ?? []), { id: application.id, role: application.role.trim() || application.title.trim() || "an application", on }]);
  }
  return found;
}

/** The ones sent to one company. */
export async function appliedBefore(company: string, exclude: readonly string[] = []): Promise<AppliedBefore[]> {
  return (await loadAppliedBefore([company], exclude)).get(companyKey(company)) ?? [];
}

/** "You applied to Ledgerly for Backend Engineer on 3 Oct 2026, and 2 more times." Empty without any. */
export function appliedBeforeLine(company: string, before: readonly AppliedBefore[]): string {
  if (before.length === 0) return "";
  const [latest, ...earlier] = before;
  const more = earlier.length === 0 ? "" : earlier.length === 1 ? ", and once before that" : `, and ${earlier.length} times before that`;
  return `You applied to ${company.trim() || "this company"} for ${latest.role} on ${latest.on}${more}.`;
}
