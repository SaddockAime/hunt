"use client";

import { Moon, Sun } from "lucide-react";

import { useColorScheme } from "@/hooks/use-color-scheme";
import type { ColorScheme } from "@/lib/ui-preferences";

/** The light/dark switch of the pages outside the app (the front door, sign-in): the same choice as the sidebar's, remembered the same way. */
export function ColorSchemeButton({ serverScheme }: { serverScheme?: ColorScheme }) {
  const { next, toggle } = useColorScheme(serverScheme);
  const Icon = next === "dark" ? Moon : Sun;
  return (
    <button
      type="button"
      onClick={toggle}
      className="grid size-10 place-items-center rounded-control text-muted hover:bg-hover hover:text-ink motion-safe:transition-colors"
    >
      <Icon size={18} aria-hidden="true" />
      <span className="sr-only">{next === "dark" ? "Dark mode" : "Light mode"}</span>
    </button>
  );
}
