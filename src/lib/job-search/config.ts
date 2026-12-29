import "server-only";

import type { Prisma } from "@/generated/prisma/client";
import { env } from "@/lib/env";
import { BUILT_IN_PORTALS } from "@/lib/portals/built-in";
import { errorInfo, type PortalFields } from "@/lib/portals/engine";
import type { PortalConfig } from "@/lib/portals/format";
import { decryptSecret, JOB_SOURCE_KEY, SecretUnreadable } from "@/lib/secrets";
import type { SettingsData } from "@/lib/settings";
import { loadSettings, saveSettings } from "@/lib/settings-data";

import type { RequestContext } from "./adapter";
import { JobSearchError, jobSearchError } from "./errors";
import type { JobSource } from "./search";
import { sourceInfo, type JobKeyState, type JobSearchSettingsView, type PortalView } from "./sources";

// Which job sources to search, and with which fields, as saved in Settings.
// Any number can be on. Each keeps its own fields, its secrets encrypted, so a
// key only ever goes to the source it's for.

/** A source as saved (setting `portals`); its secrets are in `portalKeysEnc`. */
type SavedPortal = { on: boolean; fields: Record<string, string> };
export type SavedPortals = Record<string, SavedPortal>;
/** Each source's secret fields, encrypted (JOB_SOURCE_KEY). */
export type SavedPortalKeys = Record<string, Record<string, string>>;

/** A source in effect: what's saved, else the config's defaults. */
export type PortalSetup = {
  id: JobSource;
  config: PortalConfig;
  on: boolean;
  /** Text, list and choice fields' values. */
  fields: Record<string, string>;
  /** Secret fields: the value (server only, never sent to the browser) and whether there is one. */
  keys: Record<string, { value: string | null; state: JobKeyState }>;
};

export type JobSearchConfig = {
  /** Every source, in the order Settings lists them. */
  portals: PortalSetup[];
};

type SavedJobSettings = Pick<SettingsData, "portals" | "portalKeysEnc">;

/** A saved key, decrypted. */
function keyOf(stored: string | undefined, secret?: string): { value: string | null; state: JobKeyState } {
  if (!stored) return { value: null, state: "none" };
  try {
    return { value: decryptSecret(JOB_SOURCE_KEY, stored, secret), state: "set" };
  } catch (error) {
    if (!(error instanceof SecretUnreadable)) throw error;
    return { value: null, state: "unreadable" };
  }
}

export function resolveJobSearchConfig(saved: SavedJobSettings, secret?: string): JobSearchConfig {
  return {
    portals: BUILT_IN_PORTALS.map((config) => {
      const id: JobSource = config.id;
      const state = saved.portals?.[id];
      const keys: PortalSetup["keys"] = {};
      const fields: Record<string, string> = {};
      for (const field of config.fields) {
        if (field.type === "secret") keys[field.name] = keyOf(saved.portalKeysEnc[id]?.[field.name], secret);
        else if (field.type === "choice") {
          const chosen = state?.fields[field.name];
          fields[field.name] = field.options.some((option) => option.value === chosen) ? chosen! : field.default;
        } else if (field.type === "text") fields[field.name] = state?.fields[field.name] ?? "";
        // A list starts with the source's own, until one is saved (an empty one included).
        else if (field.type === "list") fields[field.name] = state?.fields[field.name] ?? field.default?.join("\n") ?? "";
      }
      return { id, config, on: state?.on ?? false, fields, keys };
    }),
  };
}

/** The job search configuration in effect right now. */
export async function loadJobSearchConfig(): Promise<JobSearchConfig> {
  return resolveJobSearchConfig(await loadSettings());
}

/** The sources switched on, in Settings order. */
export const enabledPortals = (config: JobSearchConfig): JobSource[] => config.portals.filter((portal) => portal.on).map((portal) => portal.id);

/** A source's setup; undefined for an unknown id. */
export const portalSetup = (config: JobSearchConfig, id: string): PortalSetup | undefined => config.portals.find((portal) => portal.id === id);

const pickInfo = ({ name, description, tag, keyUrl, quotaPeriod, countries, kinds }: ReturnType<typeof sourceInfo>) => ({
  name,
  description,
  tag,
  keyUrl,
  quotaPeriod,
  countries: countries ? [...countries] : null,
  kinds: [...kinds],
});

/** What Settings → Job sources shows: every source, its fields and the keys' states, never the keys. */
export function jobSearchView(config: JobSearchConfig): JobSearchSettingsView {
  const portals: PortalView[] = config.portals.map((portal) => ({
    id: portal.id,
    // Plain values only: this goes to the browser, which can't take the credit link's pattern.
    ...pickInfo(sourceInfo(portal.id)),
    on: portal.on,
    fields: portal.config.fields
      .filter((field) => field.type !== "server")
      .map((field) =>
        field.type === "secret"
          ? { name: field.name, label: field.label, type: "secret" as const, keyState: portal.keys[field.name].state }
          : field.type === "choice"
            ? { name: field.name, label: field.label, type: "choice" as const, value: portal.fields[field.name], options: field.options.map(({ value, label }) => ({ value, label })) }
            : field.type === "list"
              ? { name: field.name, label: field.label, type: "list" as const, value: portal.fields[field.name] ?? "", max: field.max, help: field.help ?? null }
              : { name: field.name, label: field.label, type: "text" as const, value: portal.fields[field.name] ?? "" },
      ),
  }));
  return { portals };
}

/** Where a source's requests go: its own address, unless the end-to-end tests point every source at their fake one. */
export function requestContext(source: JobSource, base = env.DOSSIER_JOBS_TEST_BASE_URL): RequestContext {
  return base ? { baseUrl: `${base.replace(/\/+$/, "")}/${source.toLowerCase()}` } : {};
}

/**
 * The fields a source needs, keys included, or a JobSearchError saying what's
 * missing. Every request to a source asks here first.
 */
export function credentialsFor(config: JobSearchConfig, source: JobSource): PortalFields {
  const portal = portalSetup(config, source);
  if (!portal) throw jobSearchError("off", source);
  const fields: Record<string, string> = { ...portal.fields };
  for (const field of portal.config.fields) {
    if (field.type === "secret") {
      const key = portal.keys[field.name];
      if (key.value) fields[field.name] = key.value;
      else if (field.required) {
        throw key.state === "unreadable"
          ? new JobSearchError("no-key", `Your saved ${sourceInfo(source).name} key can't be read. Enter it again in Settings → Job sources.`)
          : jobSearchError("no-key", source);
      }
    } else if (field.type === "text" && field.required && !fields[field.name]) throw jobSearchError("no-key", source);
    // "Add your Greenhouse boards…": named from the field.
    else if (field.type === "list" && field.required && !fields[field.name]) throw jobSearchError("no-key", source, { info: errorInfo(portal.config) });
  }
  return fields;
}

/** Saves the sources: `change` gets the sources and keys as they stand and returns them changed. */
export async function savePortals(
  change: (current: { portals: SavedPortals; keys: SavedPortalKeys }) => { portals: SavedPortals; keys: SavedPortalKeys },
  db?: Prisma.TransactionClient,
): Promise<void> {
  const saved = await loadSettings(db);
  const next = change({ portals: saved.portals ?? {}, keys: saved.portalKeysEnc });
  await saveSettings({ portals: next.portals, portalKeysEnc: next.keys }, db);
}
