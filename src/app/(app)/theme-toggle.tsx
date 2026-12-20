"use client";

import { Moon, Sun } from "lucide-react";

import { useColorScheme } from "@/hooks/use-color-scheme";
import { cn } from "@/lib/cn";
import type { ColorScheme } from "@/lib/ui-preferences";

import { useSidebarCollapsed } from "./sidebar-frame";

/** The sidebar's light/dark switch (see useColorScheme). */
export function ThemeToggle({ serverScheme }: { serverScheme?: ColorScheme }) {
  const collapsed = useSidebarCollapsed();
  const { next, toggle } = useColorScheme(serverScheme);
  const label = next === "dark" ? "Dark mode" : "Light mode";
  const Icon = next === "dark" ? Moon : Sun;

  return (
    <button
      type="button"
      onClick={toggle}
      title={collapsed ? label : undefined}
      className={cn(
        "flex w-full items-center gap-1.5 rounded-control px-3 py-1.5 text-left text-sm font-medium text-muted hover:bg-hover hover:text-ink motion-safe:transition-colors",
        collapsed && "justify-center px-1.5",
      )}
    >
      <Icon size={16} aria-hidden="true" className="shrink-0" />
      <span className={cn(collapsed && "sr-only")}>{label}</span>
    </button>
  );
}
