"use client";

import { useSyncExternalStore } from "react";

/**
 * hunt: whether a media query matches, kept in step with the window. False on
 * the server and where the browser can't say (tests), so the server's page
 * is the wide one and a narrow screen switches after it loads.
 */
export function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (changed) => {
      const list = typeof window !== "undefined" ? window.matchMedia?.(query) : undefined;
      list?.addEventListener?.("change", changed);
      return () => list?.removeEventListener?.("change", changed);
    },
    () => (typeof window !== "undefined" ? (window.matchMedia?.(query).matches ?? false) : false),
    () => false,
  );
}

/** A phone, or a window as narrow: below Tailwind's md (768px). */
export const NARROW = "(max-width: 767.98px)";
