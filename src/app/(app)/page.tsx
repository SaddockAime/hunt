import type { Metadata } from "next";

import { periodFromParam } from "@/lib/dashboard";
import { loadDashboard } from "@/lib/dashboard-data";
import { loadGetStarted } from "@/lib/get-started-data";
import { noteDay, noteState } from "@/lib/daily-note";
import { longDate } from "@/lib/dates";
import { dayPeriod, hourIn } from "@/lib/greeting";
import { loadProfileName } from "@/lib/profile-data";
import { loadSettings } from "@/lib/settings-data";
import { userTimeZone } from "@/lib/time-zone";

import { Dashboard } from "./dashboard";

export const metadata: Metadata = { title: "Home" };

/**
 * Where the search stands (PRD §6.7). Read fresh on every visit, so a status
 * change anywhere shows at once (DSH-6). `?period=` picks the time filter,
 * else the one last used (E9-8). Interview times show in the browser's time
 * zone (E9-9).
 */
export default async function DashboardPage({ searchParams }: PageProps<"/">) {
  const [{ period: param }, settings, timeZone] = await Promise.all([searchParams, loadSettings(), userTimeZone()]);
  const now = new Date();
  const range = periodFromParam(param) ?? settings.dashboardPeriod;
  const [figures, name, getStarted] = await Promise.all([
    loadDashboard({ period: range, quietDays: settings.quietDays, timeZone }),
    loadProfileName(),
    loadGetStarted(settings),
  ]);
  return (
    <Dashboard
      figures={figures}
      firstName={name.trim().split(/\s+/)[0] ?? ""}
      period={dayPeriod(hourIn(timeZone))}
      today={longDate(now, timeZone)}
      note={noteState(settings.dailyNote, noteDay(now, timeZone))}
      range={range}
      quietDays={settings.quietDays}
      empty={figures.total === 0}
      getStarted={getStarted}
    />
  );
}
