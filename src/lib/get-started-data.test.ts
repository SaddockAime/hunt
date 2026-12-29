import { beforeEach, describe, expect, it, vi } from "vitest";

// hunt: what the dashboard's Get started list ticks, from what hunt can see.

const state = vi.hoisted(() => ({ ai: false, admin: true, portals: [] as unknown[] }));
vi.mock("@/lib/ai/config", () => ({ isAiConfigured: async () => state.ai }));
vi.mock("@/lib/auth/session", () => ({ getSession: async () => ({ admin: state.admin }) }));
vi.mock("@/lib/job-search/config", () => ({ loadJobSearchConfig: async () => ({}), enabledPortals: () => state.portals }));
vi.mock("@/lib/prisma", () => ({ prisma: { profile: { findFirst: async () => ({ levelFrom: "MID", levelTo: null, workplaceSeenAt: new Date() }) } } }));

import type { SettingsData } from "@/lib/settings";

import { loadGetStarted } from "./get-started-data";

const settings = (changes: Partial<SettingsData> = {}) => ({ getStartedHidden: false, letterTemplate: null, agentEnabled: false, exportedAt: null, ...changes }) as SettingsData;
const done = async (changes: Partial<SettingsData> = {}) => Object.fromEntries(((await loadGetStarted(settings(changes)))?.items ?? []).map((item) => [item.id, item.done]));

beforeEach(() => Object.assign(state, { ai: false, admin: true, portals: [] }));

describe("loadGetStarted", () => {
  it("ticks the backup step only once an export was downloaded", async () => {
    expect((await done()).backup).toBe(false);
    expect((await done({ exportedAt: "2026-12-12T10:00:00.000Z" })).backup).toBe(true);
  });

  it("ticks the letter from the user's own template", async () => {
    expect(await done()).toMatchObject({ profile: true, letter: false, jobs: false });
    state.portals = [{}];
    expect(await done({ letterTemplate: "Dear {company}," })).toMatchObject({ letter: true, jobs: true });
  });

  it("asks only whoever runs the copy to turn on job sources", async () => {
    expect(await done()).toHaveProperty("jobs");
    state.admin = false;
    expect(await done()).not.toHaveProperty("jobs");
  });

  it("goes away when hidden, and once everything needed is done", async () => {
    expect(await loadGetStarted(settings({ getStartedHidden: true }))).toBeNull();
    state.portals = [{}];
    state.ai = true;
    expect(await loadGetStarted(settings({ agentEnabled: true, exportedAt: "2026-12-12T10:00:00.000Z" }))).toBeNull();
  });
});
