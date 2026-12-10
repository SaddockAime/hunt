import "server-only";

import { cookies } from "next/headers";

import { TIME_ZONE_COOKIE } from "@/lib/greeting";
import { loadSettings, saveSettings } from "@/lib/settings-data";

/** Whether `Intl` takes `zone` as a time zone. */
function isTimeZone(zone: string | undefined): zone is string {
  if (!zone) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: zone });
    return true;
  } catch {
    return false;
  }
}

/**
 * The browser's time zone as it last told the server (the dashboard's
 * greeting keeps it in a cookie), for showing times the user picked, such as
 * an interview (E9-9). Undefined when unknown: then the server's own is used.
 */
export async function userTimeZone(): Promise<string | undefined> {
  const value = (await cookies()).get(TIME_ZONE_COOKIE)?.value;
  if (!value) return undefined;
  try {
    const zone = decodeURIComponent(value);
    return isTimeZone(zone) ? zone : undefined;
  } catch {
    return undefined;
  }
}

/**
 * hunt: plain UTC from a browser while the server knows better (TZ in
 * .env.hunt), for work done on a schedule. Privacy-minded and headless browsers say UTC whatever the
 * clock on the wall, which put the agent's schedule two hours out in Kigali.
 */
function hiddenZone(zone: string): boolean {
  return /^(?:Etc\/)?(?:UTC|UCT|GMT|Universal|Zulu)$/i.test(zone) && !/^(?:Etc\/)?(?:UTC|UCT|GMT|Universal|Zulu)$/i.test(serverTimeZone());
}

/**
 * The server's own time zone, or UTC when it has none `Intl` takes: an
 * empty TZ makes Node report "Etc/Unknown", and some values none at all
 * (#258).
 */
export function serverTimeZone(): string {
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone as string | undefined;
  return isTimeZone(zone) ? zone : "UTC";
}

/**
 * The user's time zone where there may be no request, as in the inbox
 * check or a job: this request's browser zone when there is one, else the
 * one the browser last told the server, else the server's own.
 */
export async function lastKnownTimeZone(): Promise<string> {
  let zone: string | undefined;
  try {
    zone = await userTimeZone();
  } catch {
    // No request: cookies() can't be read here.
  }
  const remembered = (await loadSettings()).browserTimeZone;
  // hunt: for the schedule, a plain UTC from the browser gives way to the server's zone.
  // Pages still show times in the browser's own zone, as the browser renders them.
  const told = [zone, remembered].find((candidate): candidate is string => Boolean(candidate) && !hiddenZone(candidate!));
  return told ?? serverTimeZone();
}

/** Keeps the address Dossier was opened at, for notifications' links (E26-1); called after a page, like the zone. */
export async function rememberOrigin(origin: string): Promise<void> {
  const { lastOrigin } = await loadSettings();
  if (lastOrigin !== origin) await saveSettings({ lastOrigin: origin });
}

/** Keeps the browser's zone for work done without a request; called after a page with the zone its request had. */
export async function rememberBrowserTimeZone(zone: string | undefined): Promise<void> {
  if (!zone) return;
  const { browserTimeZone } = await loadSettings();
  if (browserTimeZone !== zone) await saveSettings({ browserTimeZone: zone });
}
