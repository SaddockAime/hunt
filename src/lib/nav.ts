import { BriefcaseBusiness, CircleHelp, FileText, House, Search, Settings, UserRound, type LucideIcon } from "lucide-react";

// The app's sections, shared by the sidebar and the page bar so they always agree.

export type NavItem = {
  href: string;
  label: string;
  icon: LucideIcon;
  /** Whether the item is the current section; defaults to its own path and below. */
  isActive?: (pathname: string) => boolean;
};

const within = (pathname: string, base: string) =>
  pathname === base || pathname.startsWith(`${base}/`);

/**
 * The sections in groups: home, then finding work and tracking it, and the
 * profiles. The last group sits at the bottom. The daily search is under Jobs,
 * and what's ready to send under Applications.
 */
export const NAV: { label?: string; items: NavItem[]; profiles?: true }[] = [
  {
    items: [
      { href: "/", label: "Home", icon: House, isActive: (pathname) => pathname === "/" },
      { href: "/jobs", label: "Jobs", icon: Search, isActive: (pathname) => within(pathname, "/jobs") || within(pathname, "/agent") },
      {
        href: "/applications",
        label: "Applications",
        icon: BriefcaseBusiness,
        // A new application becomes one, so the flow belongs to Applications.
        isActive: (pathname) => within(pathname, "/applications") || within(pathname, "/new") || within(pathname, "/apply"),
      },
    ],
  },
  {
    label: "Your profiles",
    // The sidebar lists each profile here (E27-5); these two are the rail's icons and the page bar's sections.
    profiles: true,
    items: [
      { href: "/profile", label: "Profile", icon: UserRound },
      { href: "/resume", label: "Base resume", icon: FileText },
    ],
  },
  {
    items: [
      { href: "/settings", label: "Settings", icon: Settings },
      // hunt: what each part does, in plain words.
      { href: "/help", label: "Help", icon: CircleHelp },
    ],
  },
];

export const isCurrent = ({ href, isActive = (path) => within(path, href) }: NavItem, pathname: string) => isActive(pathname);

/** The section a path belongs to, for the page bar's title; undefined outside them all. */
export function currentSection(pathname: string): NavItem | undefined {
  return NAV.flatMap((group) => group.items).find((item) => isCurrent(item, pathname));
}
