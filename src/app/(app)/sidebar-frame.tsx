"use client";

import { Menu, PanelLeftClose, PanelLeftOpen, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { createContext, use, useEffect, useRef, useState, type ReactNode } from "react";

import { useMediaQuery } from "@/hooks/use-media-query";
import { cn } from "@/lib/cn";
import { isCurrent, NAV } from "@/lib/nav";
import { APPLICATION_SIDEBAR_COOKIE, rememberPreference, SIDEBAR_COOKIE } from "@/lib/ui-preferences";

const CollapsedContext = createContext<{ collapsed: boolean; expand: () => void }>({ collapsed: false, expand: () => {} });

/** Whether the sidebar is collapsed to its icons, for the parts that need more than CSS. */
export function useSidebarCollapsed(): boolean {
  return use(CollapsedContext).collapsed;
}

/** Opens a collapsed sidebar, for a part that needs its full width (the update notice). */
export function useExpandSidebar(): () => void {
  return use(CollapsedContext).expand;
}

/** hunt: the places a phone's tab bar keeps in reach; the rest are in the menu. */
const TAB_HREFS = ["/", "/apply", "/jobs", "/applications"];
const TABS = TAB_HREFS.map((href) => NAV.flatMap((group) => group.items).find((item) => item.href === href)!);

/** Below this width (Tailwind's lg), the sidebar is a menu that slides in, and a tab bar sits at the bottom. */
const WIDE = "(min-width: 1024px)";
const NOT_WIDE = "(max-width: 1023.98px)";

/** An application's own screen, where the sidebar keeps its own state (E27-8); not the list, nor New application. */
const isApplicationScreen = (pathname: string | null) => /^\/applications\/[^/]+/.test(pathname ?? "");

/**
 * The sidebar's frame, collapsible to a strip of icons.
 * The choice is kept in a cookie, so the server renders the next page the
 * same way. An application's screen has its own, collapsed until the user
 * opens it there, so the document gets the room (E27-8); toggling one never
 * changes the other. Inside, `group-data-collapsed/sidebar:` variants hide
 * what doesn't fit, so the server-rendered parts need no state of their own.
 *
 * hunt: on a phone or a narrow window, the sidebar is a menu that slides in
 * over the page, opened from a tab bar at the bottom that keeps the four
 * places used most in reach. Escape, the backdrop or going to a page closes
 * it, and focus goes back to the Menu button.
 */
export function SidebarFrame({
  initialCollapsed,
  initialApplicationCollapsed = true,
  brand,
  counts,
  children,
}: {
  initialCollapsed: boolean;
  /** Badges by nav item, for the tab bar too. */
  counts?: Record<string, number>;
  /** On an application's screen. */
  initialApplicationCollapsed?: boolean;
  /** The logo, which the expand button replaces on hover while collapsed. */
  brand: ReactNode;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const onApplication = isApplicationScreen(pathname);
  // hunt: the menu on a narrow screen, closed again on every page.
  const [menu, setMenu] = useState(false);
  const [menuPath, setMenuPath] = useState(pathname);
  if (pathname !== menuPath) {
    setMenuPath(pathname);
    setMenu(false);
  }
  const aside = useRef<HTMLElement>(null);
  const menuButton = useRef<HTMLButtonElement>(null);
  const wasOpen = useRef(false);
  useEffect(() => {
    if (!menu) {
      // Back to the button that opened it, only after it was open.
      if (wasOpen.current) menuButton.current?.focus();
      wasOpen.current = false;
      return;
    }
    wasOpen.current = true;
    aside.current?.querySelector<HTMLElement>("a[href], button:not([disabled])")?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMenu(false);
    };
    const wide = window.matchMedia?.(WIDE);
    const onWide = () => wide?.matches && setMenu(false);
    document.addEventListener("keydown", onKey);
    wide?.addEventListener?.("change", onWide);
    return () => {
      document.removeEventListener("keydown", onKey);
      wide?.removeEventListener?.("change", onWide);
    };
  }, [menu]);
  // The tab bar only where it shows, so a wide window has one link to each place (the server renders the wide page).
  const narrow = useMediaQuery(NOT_WIDE);
  const [elsewhere, setElsewhere] = useState(initialCollapsed);
  const [onScreen, setOnScreen] = useState(initialApplicationCollapsed);
  const collapsed = onApplication ? onScreen : elsewhere;
  const change = (next: boolean) => {
    (onApplication ? setOnScreen : setElsewhere)(next);
    rememberPreference(onApplication ? APPLICATION_SIDEBAR_COOKIE : SIDEBAR_COOKIE, next ? "collapsed" : "expanded");
  };
  const toggle = () => change(!collapsed);
  const Icon = collapsed ? PanelLeftOpen : PanelLeftClose;

  return (
    <CollapsedContext value={{ collapsed, expand: () => change(false) }}>
      <aside
        ref={aside}
        id="sidebar"
        aria-label="Sidebar"
        // The menu is always whole, with its labels.
        data-collapsed={(collapsed && !menu) || undefined}
        className={cn(
          "group/sidebar sticky top-0 flex h-screen shrink-0 flex-col self-start overflow-x-hidden overflow-y-auto border-r border-line bg-sidebar motion-safe:transition-[width] motion-safe:duration-200",
          collapsed && !menu ? "w-[60px]" : "w-[264px]",
          menu ? "max-lg:fixed max-lg:inset-y-0 max-lg:left-0 max-lg:z-50 max-lg:w-[min(300px,85vw)] max-lg:shadow-menu" : "max-lg:hidden",
        )}
      >
        <div
          className={cn(
            "group/header relative flex items-center gap-2 border-b border-line",
            collapsed ? "justify-center px-1 py-3" : "pt-3 pr-3 pb-4 pl-4",
          )}
        >
          <div
            className={cn(
              "flex min-w-0 flex-1 items-center gap-2",
              // Collapsed, the logo and the expand button share one slot.
              collapsed &&
                // hunt: a touch screen has no hover, so the expand button shows there all the time.
                "flex-none group-hover/header:opacity-0 group-has-[button:focus-visible]/header:opacity-0 motion-safe:transition-opacity [@media(pointer:coarse)]:opacity-0",
            )}
          >
            {brand}
          </div>
          <button
            type="button"
            onClick={toggle}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            className={cn(
              "grid size-7 shrink-0 place-items-center rounded-control text-muted hover:bg-hover hover:text-ink max-lg:hidden",
              collapsed &&
                "absolute inset-0 m-auto size-8 bg-surface opacity-0 group-hover/header:opacity-100 focus-visible:opacity-100 motion-safe:transition-opacity [@media(pointer:coarse)]:opacity-100",
            )}
          >
            <Icon size={16} aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => setMenu(false)}
            aria-label="Close menu"
            title="Close menu"
            className="grid size-9 shrink-0 place-items-center rounded-control text-muted hover:bg-hover hover:text-ink lg:hidden"
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>
        {children}
      </aside>
      {menu && (
        // The page behind the menu, dimmed; a click on it closes the menu (Escape does too, for the keyboard).
        <div aria-hidden="true" onClick={() => setMenu(false)} className="fixed inset-0 z-40 bg-black/35 lg:hidden" />
      )}
      {narrow && (
        <nav
          aria-label="Shortcuts"
          className="fixed inset-x-0 bottom-0 z-30 flex border-t border-line bg-sidebar pb-[env(safe-area-inset-bottom)] lg:hidden print:hidden"
        >
          {TABS.map((item) => {
            const TabIcon = item.icon;
            const current = isCurrent(item, pathname ?? "");
            const count = counts?.[item.href] ?? 0;
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={current ? "page" : undefined}
                // "To apply 3 waiting": it starts with what's shown, as voice control expects.
                aria-label={count > 0 ? `${item.label} ${count} waiting` : undefined}
                className={cn(
                  "relative flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 text-[11px] font-medium",
                  current ? "text-ink" : "text-muted hover:text-ink",
                )}
              >
                <TabIcon size={20} aria-hidden="true" />
                {item.label}
                {count > 0 && " "}
                {count > 0 && (
                  <span aria-hidden="true" className="absolute top-1.5 left-[calc(50%+6px)] rounded-full bg-primary px-1.5 text-[10px] leading-4 font-semibold text-on-primary">
                    {count}
                  </span>
                )}
              </Link>
            );
          })}
          <button
            ref={menuButton}
            type="button"
            onClick={() => setMenu(true)}
            aria-expanded={menu}
            aria-controls="sidebar"
            className="flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 text-[11px] font-medium text-muted hover:text-ink"
          >
            <Menu size={20} aria-hidden="true" />
            Menu
          </button>
        </nav>
      )}
    </CollapsedContext>
  );
}
