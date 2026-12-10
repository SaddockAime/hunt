import "server-only";

import { SENT_WAY } from "@/lib/application-flag";
import { prisma } from "@/lib/prisma";
import { statusInfo } from "@/lib/status";

// hunt: "where I applied", as a file. Every application the user sent,
// archived ones too, the latest first: who, what, when, how, where the
// posting is, and where it stands. A CSV, so it opens in any spreadsheet.

export type AppliedRow = { company: string; role: string; sentOn: string; how: string; link: string; status: string; lastChange: string };

/** The calendar day a moment falls on in `timeZone`, as "2026-10-22". */
const dayIn = (date: Date, timeZone: string | undefined) => new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(date);

export async function loadApplied(timeZone?: string): Promise<AppliedRow[]> {
  const applications = await prisma.application.findMany({
    where: { sentAt: { not: null } },
    orderBy: [{ sentAt: "desc" }, { id: "asc" }],
    select: { title: true, company: true, role: true, postingUrl: true, status: true, sentAt: true, sentVia: true, archivedAt: true, updatedAt: true, events: { select: { at: true }, orderBy: { at: "desc" }, take: 1 } },
  });
  return applications.map((application) => ({
    company: application.company.trim(),
    role: application.role.trim() || application.title.trim(),
    sentOn: dayIn(application.sentAt!, timeZone),
    how: application.sentVia ? SENT_WAY[application.sentVia] : "",
    link: /^https?:\/\//i.test(application.postingUrl) ? application.postingUrl : "",
    status: `${statusInfo(application.status).label}${application.archivedAt ? " (archived)" : ""}`,
    lastChange: dayIn(application.events[0]?.at ?? application.updatedAt, timeZone),
  }));
}

/**
 * A cell as CSV wants it. A posting's own words can start with "=", "+", "-"
 * or "@", which a spreadsheet would run as a formula: those get a leading
 * apostrophe, so they stay text.
 */
function cell(value: string): string {
  const text = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

const HEADER = ["Company", "Role", "Sent on", "How", "Link", "Status", "Last change"];

/** The rows as a CSV file's text, with the mark that tells Excel it's UTF-8. */
export function appliedCsv(rows: readonly AppliedRow[]): string {
  const lines = [HEADER, ...rows.map((row) => [row.company, row.role, row.sentOn, row.how, row.link, row.status, row.lastChange])];
  return `﻿${lines.map((line) => line.map(cell).join(",")).join("\r\n")}\r\n`;
}

/** "hunt-applied-2026-12-10.csv". */
export function appliedFileName(now = new Date()): string {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `hunt-applied-${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}.csv`;
}
