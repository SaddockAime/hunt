import { beforeEach, describe, expect, it, vi } from "vitest";

// hunt: what the dashboard's Get started list ticks, from what hunt can see.

const state = vi.hoisted(() => ({ ai: false, google: 0, mailbox: 0, channels: [] as unknown[], portals: [] as unknown[] }));
vi.mock("@/lib/ai/config", () => ({ isAiConfigured: async () => state.ai }));
vi.mock("@/lib/job-search/config", () => ({ loadJobSearchConfig: async () => ({}), enabledPortals: () => state.portals }));
vi.mock("@/lib/notifications/store", () => ({ listChannels: async () => state.channels }));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    profile: { findFirst: async () => ({ levelFrom: "MID", levelTo: null, workplaceSeenAt: new Date() }) },
    googleAccount: { count: async () => state.google },
    mailAccount: { count: async () => state.mailbox },
  },
}));

import type { SettingsData } from "@/lib/settings";

import { loadGetStarted } from "./get-started-data";

const settings = (changes: Partial<SettingsData> = {}) => ({ getStartedHidden: false, letterTemplate: null, agentEnabled: false, exportedAt: null, ...changes }) as SettingsData;
const done = async (changes: Partial<SettingsData> = {}) => Object.fromEntries(((await loadGetStarted(settings(changes)))?.items ?? []).map((item) => [item.id, item.done]));

beforeEach(() => Object.assign(state, { ai: false, google: 0, mailbox: 0, channels: [], portals: [] }));

describe("loadGetStarted", () => {
  it("ticks the backup step only once an export was downloaded: a nightly backup beside the data doesn't count", async () => {
    expect((await done()).backup).toBe(false);
    expect((await done({ exportedAt: "2026-12-12T10:00:00.000Z" })).backup).toBe(true);
  });

  it("ticks the letter from the user's own template, and the mailbox from either kind", async () => {
    expect(await done()).toMatchObject({ profile: true, letter: false, mail: false });
    state.mailbox = 1;
    expect(await done({ letterTemplate: "Dear {company}," })).toMatchObject({ letter: true, mail: true });
  });

  it("goes away when hidden, and once everything needed is done", async () => {
    expect(await loadGetStarted(settings({ getStartedHidden: true }))).toBeNull();
    state.portals = [{}];
    state.ai = true;
    expect(await loadGetStarted(settings({ agentEnabled: true, exportedAt: "2026-12-12T10:00:00.000Z" }))).toBeNull();
  });
});
