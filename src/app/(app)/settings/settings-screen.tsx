"use client";

import Link from "next/link";
import type { ReactNode } from "react";

import { PageHeader } from "@/components/page-header";
import { SavedIndicator } from "@/components/saved-indicator";
import { TrackSaveContext, useSaveTracker } from "@/components/save-tracker";
import { cn } from "@/lib/cn";

import { PEOPLE_SECTION, SETTINGS_SECTIONS, settingsSectionHref, type SettingsSectionId } from "./sections";

/**
 * The Settings frame: the section list, then the section, with a column on
 * the right for some. Every control saves on its own; the header says when
 * it's done.
 */
export function SettingsScreen({ section, admin, aside, children }: { section: SettingsSectionId; admin: boolean; aside?: ReactNode; children: ReactNode }) {
  const saves = useSaveTracker();

  return (
    <TrackSaveContext value={saves.track}>
      <PageHeader title="Settings" description="Every change saves on its own." actions={<SavedIndicator status={saves.status} savedAt={saves.savedAt} />} />
      <div className="flex flex-wrap items-start gap-x-10 gap-y-8 px-4 md:px-10 pb-20 lg:flex-nowrap">
        <nav aria-label="Settings sections" className="flex w-full flex-wrap gap-1 lg:w-[220px] lg:flex-none lg:flex-col">
          {[...SETTINGS_SECTIONS, ...(admin ? [PEOPLE_SECTION] : [])].map(({ id, label }) => (
            <Link
              key={id}
              href={settingsSectionHref(id)}
              aria-current={id === section ? "page" : undefined}
              className={cn("rounded-control px-3 py-2 text-sm text-ink hover:bg-hover hover:text-ink", id === section && "bg-selected font-medium hover:bg-selected")}
            >
              {label}
            </Link>
          ))}
        </nav>
        {/* The column on the right sits beside the section only where both have room; below that, under it. */}
        <div className="flex min-w-0 flex-1 flex-wrap items-start gap-x-10 gap-y-8 min-[1500px]:flex-nowrap">
          <div className="@container flex max-w-[820px] min-w-0 flex-[1_1_420px] flex-col gap-5">{children}</div>
          {aside && <aside className="w-full max-w-[820px] min-[1500px]:w-[380px] min-[1500px]:flex-none">{aside}</aside>}
        </div>
      </div>
    </TrackSaveContext>
  );
}

/** A section's title and introduction. */
export function SettingsSectionIntro({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <h2 className="font-serif text-section">{title}</h2>
      {children && <p className="text-sm text-pretty text-muted">{children}</p>}
    </div>
  );
}
