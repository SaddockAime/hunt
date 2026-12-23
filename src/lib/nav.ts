import { Bot, BriefcaseBusiness, CircleHelp, FileText, Files, House, Inbox, Rocket, Search, Send, Settings, UserRound, type LucideIcon } from "lucide-react";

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
 * The sections in groups, as the UI refresh has them (E27-3): Dashboard,
 * then what the user is tracking, where they find work, and their profiles.
 * The last group sits at the bottom.
 */
export const NAV: { label?: string; items: NavItem[]; profiles?: true }[] = [
  { items: [{ href: "/", label: "Dashboard", icon: House, isActive: (pathname) => pathname === "/" }] },
  {
    label: "Track",
    items: [
      {
        href: "/applications",
        label: "Applications",
        icon: BriefcaseBusiness,
        // A new application becomes one, so the flow belongs to Applications.
        isActive: (pathname) => within(pathname, "/applications") || within(pathname, "/new"),
      },
      // hunt: the approved drafts waiting to go out, to send one after another.
      { href: "/apply", label: "To apply", icon: Send },
      { href: "/inbox", label: "Inbox", icon: Inbox },
    ],
  },
  {
    label: "Find work",
    items: [
      { href: "/jobs", label: "Positions", icon: Search },
      { href: "/startups", label: "Startups", icon: Rocket },
      { href: "/agent", label: "Agent", icon: Bot },
    ],
  },
  {
    // hunt: a resume and cover letter for a kind of role, without a job posting or an application.
    label: "Write",
    items: [{ href: "/documents", label: "Documents", icon: Files }],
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
      // hunt: the tokens each AI task used (#290) are a page of Settings → AI provider, not a section of their own.
      { href: "/settings", label: "Settings", icon: Settings, isActive: (pathname) => within(pathname, "/settings") || within(pathname, "/usage") },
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
