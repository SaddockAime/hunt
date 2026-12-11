"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Fragment } from "react";

import { ScoreRing } from "@/components/score-ring";
import { NARROW, useMediaQuery } from "@/hooks/use-media-query";
import { StatusDot } from "@/components/ui/status-dot";
import type { ApplicationStatus } from "@/generated/prisma/enums";
import type { ApplicationRow } from "@/lib/applications-data";
import { NATURAL_ORDER, type Sort, type SortKey } from "@/lib/applications-list";
import { cn } from "@/lib/cn";
import { STATUSES } from "@/lib/status";

import { RowMenu } from "./row-menu";

/** hunt: when the user approved it, after Sent; it doesn't sort. */
const APPROVED_AFTER: SortKey = "sent";

const COLUMNS: { key: SortKey; label: string; className: string }[] = [
  { key: "role", label: "Role", className: "w-[30%]" },
  { key: "status", label: "Status", className: "w-[168px]" },
  { key: "match", label: "Match", className: "w-[76px]" },
  { key: "location", label: "Location", className: "w-[16%]" },
  { key: "sent", label: "Sent", className: "w-[112px]" },
  { key: "updated", label: "Updated", className: "w-[118px]" },
];

/** A column's direction as `aria-sort` names it. */
function direction({ key, reversed }: Sort): "ascending" | "descending" {
  const natural = NATURAL_ORDER[key];
  return reversed ? (natural === "ascending" ? "descending" : "ascending") : natural;
}

/**
 * The table (LST-5, LST-6): sortable columns, a status select on each row,
 * and a click anywhere on a row to open it. The role is a link, so rows are
 * reachable by keyboard.
 */
export function Table({
  rows,
  sort,
  onSort,
  onMove,
}: {
  /** Already sorted by the server. */
  rows: ApplicationRow[];
  sort: Sort;
  onSort: (sort: Sort) => void;
  onMove: (row: ApplicationRow, to: ApplicationStatus) => void;
}) {
  const router = useRouter();
  // hunt: on a phone, a card for each application instead of a table to scroll sideways.
  const narrow = useMediaQuery(NARROW);
  if (narrow) return <Cards rows={rows} onMove={onMove} />;
  return (
    // Relative, so screen-reader-only text is clipped with the table.
    <div className="relative mx-4 md:mx-10 mb-16 overflow-x-auto rounded-panel border border-line-card bg-card">
      <table className="w-full min-w-[920px] table-fixed border-collapse text-left">
        <thead>
          <tr className="border-b border-line">
            {COLUMNS.map((column) => {
              const active = sort.key === column.key;
              return (
                <Fragment key={column.key}>
                  <th scope="col" aria-sort={active ? direction(sort) : undefined} className={cn("py-3 pr-4 font-normal first:pl-5", column.className)}>
                    <button
                      type="button"
                      onClick={() => onSort({ key: column.key, reversed: active ? !sort.reversed : false })}
                      className={cn("text-label hover:text-ink", active ? "text-ink" : "text-muted")}
                    >
                      {column.label}
                      {active && <span aria-hidden="true">{direction(sort) === "descending" ? " ↓" : " ↑"}</span>}
                    </button>
                  </th>
                  {column.key === APPROVED_AFTER && (
                    <th scope="col" className="w-[92px] py-3 pr-4 text-label font-normal text-muted">
                      Approved
                    </th>
                  )}
                </Fragment>
              );
            })}
            <th scope="col" className="w-12 pr-3">
              <span className="sr-only">Actions</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr
              key={row.id}
              onClick={(event) => {
                // The select, the menu and the link handle their own clicks.
                if (!(event.target instanceof Element) || event.target.closest("a, button, select, [role=menu]")) return;
                router.push(`/applications/${row.id}`);
              }}
              className="cursor-pointer border-b border-line last:border-b-0 hover:bg-hover"
            >
              <td className="py-3.5 pr-4 pl-5">
                <Link href={`/applications/${row.id}`} className="block truncate text-field font-medium text-ink">
                  {row.role}
                </Link>
                <span className="block truncate text-meta text-muted">
                  {row.company}
                  {row.archived && <span className="ml-2 rounded-[6px] bg-track px-1.5 text-xs">Archived</span>}
                </span>
              </td>
              <td className="py-3.5 pr-4">
                <span className="flex items-center gap-2">
                  <StatusDot status={row.status} />
                  <select
                    aria-label={`Status of ${[row.role, row.company].filter(Boolean).join(", ")}`}
                    value={row.status}
                    onChange={(event) => onMove(row, event.target.value as ApplicationStatus)}
                    className="-ml-1.5 min-w-0 flex-1 cursor-pointer appearance-none rounded-[6px] border border-transparent bg-transparent py-1 pr-2 pl-1.5 text-sm text-ink hover:border-line-field focus-visible:border-primary"
                  >
                    {STATUSES.map((status) => (
                      <option key={status.value} value={status.value}>
                        {status.label}
                      </option>
                    ))}
                  </select>
                </span>
              </td>
              <td className="py-3.5 pr-4 text-sm tabular-nums">
                {row.match ? <ScoreRing hit={row.match.hit} total={row.match.total} size="sm" /> : <span className="text-muted">Not matched</span>}
              </td>
              <td className="truncate py-3.5 pr-4 text-sm text-muted">{row.location || "Not given"}</td>
              <td className="py-3.5 pr-4 text-sm text-muted">
                {row.sent ?? "Not sent"}
                {row.sent && row.sentWay && <span className="block truncate text-meta">{row.sentWay}</span>}
              </td>
              <td className="py-3.5 pr-4 text-sm text-muted">{row.approved ?? "Not yet"}</td>
              <td className="py-3.5 pr-4 text-sm text-muted">{row.updated}</td>
              <td className="py-3.5 pr-3 text-right">
                <RowMenu row={row} onMove={(to) => onMove(row, to)} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** hunt: a phone's list: each application as a card, its status changed in place, the card opening it. */
function Cards({ rows, onMove }: { rows: ApplicationRow[]; onMove: (row: ApplicationRow, to: ApplicationStatus) => void }) {
  return (
    <ul aria-label="Applications" className="mx-4 mb-16 flex flex-col gap-2.5">
      {rows.map((row) => {
        const name = [row.role, row.company].filter(Boolean).join(", ");
        return (
          <li key={row.id} className="flex flex-col gap-2 rounded-card border border-line-card bg-card px-4 py-3.5">
            <div className="flex items-start gap-3">
              <div className="min-w-0 flex-1">
                <Link href={`/applications/${row.id}`} className="block text-field font-medium text-ink">
                  {row.role}
                </Link>
                <span className="block truncate text-meta text-muted">
                  {[row.company, row.location].filter(Boolean).join(" · ")}
                  {row.archived && <span className="ml-2 rounded-[6px] bg-track px-1.5 text-xs">Archived</span>}
                </span>
              </div>
              {row.match && <ScoreRing hit={row.match.hit} total={row.match.total} size="sm" />}
              <RowMenu row={row} onMove={(to) => onMove(row, to)} />
            </div>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-meta text-muted">
              <span className="flex items-center gap-2">
                <StatusDot status={row.status} />
                <select
                  aria-label={`Status of ${name}`}
                  value={row.status}
                  onChange={(event) => onMove(row, event.target.value as ApplicationStatus)}
                  className="min-h-9 cursor-pointer appearance-none rounded-[6px] border border-line-field bg-transparent px-2 text-sm text-ink focus-visible:border-primary"
                >
                  {STATUSES.map((status) => (
                    <option key={status.value} value={status.value}>
                      {status.label}
                    </option>
                  ))}
                </select>
              </span>
              <span>{row.sent ? `Sent ${row.sent}${row.sentWay ? ` · ${row.sentWay}` : ""}` : "Not sent"}</span>
              <span>Updated {row.updated}</span>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
