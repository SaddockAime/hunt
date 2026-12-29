/** The settings sections, in the order the list shows them. */
export const SETTINGS_SECTIONS = [
  { id: "ai", label: "AI key" },
  { id: "agent", label: "Daily search" },
  { id: "jobs", label: "Job sources" },
  { id: "documents", label: "Documents" },
  { id: "signin", label: "Sign-in" },
  { id: "emails", label: "Emails from hunt" },
  { id: "data", label: "Your data" },
] as const;

/** Shown only to whoever runs this copy. */
export const PEOPLE_SECTION = { id: "people", label: "People" } as const;

const ALL_SECTIONS = [...SETTINGS_SECTIONS, PEOPLE_SECTION];

export type SettingsSectionId = (typeof ALL_SECTIONS)[number]["id"];

/** The section in `?section=`, or the first when it's missing or unknown. */
export function settingsSectionFromParam(value: string | string[] | undefined): SettingsSectionId {
  return ALL_SECTIONS.find((section) => section.id === value)?.id ?? "ai";
}

export const settingsSectionHref = (id: SettingsSectionId) => `/settings?section=${id}`;
