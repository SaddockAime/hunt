"use client";

import { FileCheck, NotebookPen, Send, type LucideIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { DocumentKind } from "@/generated/prisma/enums";
import type { Match, Unit } from "@/lib/application-data";
import { cn } from "@/lib/cn";
import { isParagraph } from "@/lib/letter-frame";

import type { Tab } from "./tabs";

// What the application's screen is built with (application-view.tsx).

/** A unit on the page: its document and id, e.g. "RESUME summary". */
export const keyOf = (kind: DocumentKind, unitId: string) => `${kind} ${unitId}`;
export const splitKey = (key: string) => {
  const space = key.indexOf(" ");
  return [key.slice(0, space) as DocumentKind, key.slice(space + 1)] as const;
};

/** How long a changed unit glows (APP-6). */
const FLASH_MS = 1600;

/** A background job being followed; `revision` goes up with each Retry. */
export type Rewrite = { jobId: string; revision: number };

/** The tab each document is on. */
export const TAB_OF: Record<DocumentKind, Tab> = { RESUME: "resume", COVER_LETTER: "letter", EMAIL: "email" };

/** The unit the next chat message is about ("Ask AI"). */
export type Target = { document: DocumentKind; unitId: string; label: string; name: string };

export const NOTHING_SAVING: Readonly<Record<string, string>> = {};

/** The header's next step's icon (E30-2), by its label. */
export const NEXT_ICONS: Readonly<Record<string, LucideIcon>> = {
  "Review and send": Send,
  "Draft a follow-up": Send,
  Prepare: NotebookPen,
  "Review offer": FileCheck,
};

/**
 * Where the letter covers each requirement (E30-4, design 4a): "Paragraph 2",
 * "Not in the letter, resume only", or for a gap, "Addressed in paragraph 4".
 */
export function letterPlaces(match: Match, units: readonly Unit[]): Record<string, string> {
  const paragraphs = units.filter(isParagraph);
  const numbers = (requirement: string) =>
    paragraphs.flatMap((unit, index) => ((unit.serves ?? []).some((entry) => entry.requirements.includes(requirement)) ? [index + 1] : []));
  const list = (values: number[]) => (values.length === 1 ? String(values[0]) : `${values.slice(0, -1).join(", ")} and ${values.at(-1)}`);
  return Object.fromEntries(
    match.items.flatMap((item) => {
      const at = numbers(item.requirement);
      if (item.result === "gap") return at.length > 0 ? [[item.requirement, `Addressed in paragraph ${list(at)}`]] : [];
      return [[item.requirement, at.length === 0 ? "Not in the letter, resume only" : `Paragraph${at.length > 1 ? "s" : ""} ${list(at)}`]];
    }),
  );
}

/** A tab's 6 px green dot (E30-2): something on it is new or ready, said to screen readers too. */
export function dot(news: string | null) {
  return (
    <>
      {news && <span className="sr-only">, {news}</span>}
      <span aria-hidden="true" className={cn("size-1.5 rounded-full", news ? "bg-success" : "bg-transparent")} />
    </>
  );
}

/** Units that glow for a moment after they changed; `start` makes them glow. */
export function useFlashing() {
  const [keys, setKeys] = useState<ReadonlySet<string>>(() => new Set());
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());

  useEffect(() => {
    const pending = timers.current;
    return () => pending.forEach((timer) => clearTimeout(timer));
  }, []);

  const start = (started: string[]) => {
    setKeys((current) => new Set([...current, ...started]));
    for (const key of started) {
      clearTimeout(timers.current.get(key));
      timers.current.set(
        key,
        setTimeout(() => {
          timers.current.delete(key);
          setKeys((current) => new Set([...current].filter((entry) => entry !== key)));
        }, FLASH_MS),
      );
    }
  };

  return { keys, start };
}
