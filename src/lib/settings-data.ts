import "server-only";

import type { Prisma, PrismaClient } from "@/generated/prisma/client";
import { currentUserId } from "@/lib/current-user";
import { prisma } from "@/lib/prisma";
import { settingsFromRows, settingValue, type SettingsData } from "@/lib/settings";

/** The settings of the whole copy rather than one person's: sign-up, and the job sources. Only an admin changes them. */
const INSTALL_KEYS = new Set<string>(["portals", "portalKeysEnc", "signUpOpen"]);

/** The settings in effect for the current user. Each profile's Base resume settings are its own (src/lib/profiles.ts). */
export async function loadSettings(db: PrismaClient | Prisma.TransactionClient = prisma): Promise<SettingsData> {
  const [own, install] = await Promise.all([db.setting.findMany(), db.installSetting.findMany()]);
  return settingsFromRows([...own.filter((row) => !INSTALL_KEYS.has(row.key)), ...install]);
}

/** The settings of the whole copy alone, where no one is signed in. */
export async function loadInstallSettings(): Promise<SettingsData> {
  return settingsFromRows(await prisma.installSetting.findMany());
}

/**
 * Saves the given settings together; null removes one, so it reads as not
 * set. Pass a transaction client to save them as part of that transaction.
 */
export async function saveSettings(changes: Partial<SettingsData>, db?: Prisma.TransactionClient): Promise<void> {
  if (!db) return prisma.$transaction((tx) => saveSettings(changes, tx));
  for (const [key, change] of Object.entries(changes)) {
    if (change === undefined) continue;
    const value = settingValue(change);
    if (INSTALL_KEYS.has(key)) {
      if (value === null) await db.installSetting.deleteMany({ where: { key } });
      else await db.installSetting.upsert({ where: { key }, create: { key, value }, update: { value } });
    } else if (value === null) await db.setting.deleteMany({ where: { key } });
    else await db.setting.upsert({ where: { userId_key: { userId: await currentUserId(), key } }, create: { key, value }, update: { value } });
  }
}
