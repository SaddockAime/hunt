import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// The server's start-up: one step that fails (the setup code's folder can't be written, a migration breaks)
// is logged and the rest still run, above all the schedulers.

const calls = vi.hoisted(() => ({ started: [] as string[], logged: [] as string[], failing: new Set<string>() }));
const step = (name: string) => () => {
  if (calls.failing.has(name)) throw new Error(`${name} failed`);
  calls.started.push(name);
};
const asyncStep = (name: string) => async () => step(name)();

vi.mock("@/lib/env", () => ({ checkEnvOnStartup: () => {} }));
vi.mock("@/lib/log", () => ({ logServerError: (where: string, error: Error) => calls.logged.push(`${where}: ${error.message}`) }));
vi.mock("@/lib/prisma", () => ({ prisma: {} }));
vi.mock("@/lib/auth/login-throttle", () => ({ liftBlockOnEveryone: asyncStep("lift") }));
vi.mock("@/lib/jobs/runner", () => ({ recoverInterruptedJobs: asyncStep("recover") }));
vi.mock("@/lib/frozen-copy", () => ({ freezeSentApplications: asyncStep("freeze") }));
vi.mock("@/lib/jobs/retention", () => ({ startJobSweep: step("sweep") }));
vi.mock("@/lib/backup-schedule", () => ({ startBackupSchedule: step("backups") }));
vi.mock("@/lib/google/sync", () => ({ startInboxSchedule: step("inbox") }));
vi.mock("@/lib/agent/schedule", () => ({ startAgentSchedule: step("agent") }));
vi.mock("@/lib/autopilot/schedule", () => ({ startAutopilotSchedule: step("autopilot") }));
vi.mock("@/lib/notifications/notify", () => ({ startNotificationSchedule: step("notifications") }));
vi.mock("@/lib/notifications/daily", () => ({ startDailyNotificationCheck: step("daily") }));
vi.mock("@/lib/startups/schedule", () => ({ startStartupsSchedule: step("startups") }));
vi.mock("@/lib/archive", () => ({ startArchiveSchedule: step("archive") }));
vi.mock("@/lib/desktop", () => ({ isDesktopApp: () => false }));
vi.mock("@/lib/auth/password-store", () => ({ passwordIsSet: () => false }));
vi.mock("@/lib/auth/owner-code", () => ({ makeCode: step("setup-code") }));
vi.mock("@/lib/portals/installed", () => ({ loadInstalledPortals: asyncStep("portals") }));
vi.mock("@/lib/job-search/config", () => ({ moveJobSettings: async () => (step("move-settings")(), false), loadJobSearchConfig: async () => ({}), arbeitsagenturStartupNotice: () => null }));
vi.mock("@/lib/library", () => ({ movePastSearches: async () => (step("move-searches")(), 0), fillMatchKeys: asyncStep("match-keys") }));
vi.mock("@/lib/agent/fill-coverage", () => ({ fillCandidateCoverage: asyncStep("coverage") }));
vi.mock("@/lib/agent/move-in", () => ({ moveAgentFinds: async () => (step("move-finds")(), 0) }));
vi.mock("@/lib/usage-ping", () => ({ recordEnvChoice: asyncStep("ping"), usagePingNotice: () => null }));
vi.mock("@/lib/settings-data", () => ({ loadSettings: async () => ({}) }));

const SCHEDULERS = ["sweep", "backups", "inbox", "agent", "autopilot", "notifications", "daily", "startups", "archive"];

beforeEach(() => {
  calls.started = [];
  calls.logged = [];
  calls.failing.clear();
  vi.stubEnv("NEXT_RUNTIME", "nodejs");
  vi.spyOn(console, "info").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("register", () => {
  it("runs every step when nothing fails", async () => {
    const { register } = await import("./instrumentation");
    await register();
    expect(calls.logged).toEqual([]);
    expect(calls.started).toEqual(expect.arrayContaining([...SCHEDULERS, "recover", "setup-code", "portals", "ping"]));
  });

  it("starts every scheduler even when the setup code can't be made (EACCES on the data folder)", async () => {
    calls.failing.add("setup-code");
    const { register } = await import("./instrumentation");
    await register();
    expect(calls.logged).toEqual(["first run: setup-code failed"]);
    expect(calls.started).toEqual(expect.arrayContaining(SCHEDULERS));
  });

  it("starts the archive timer even when a move of old data breaks, and goes on to the later steps", async () => {
    calls.failing.add("move-settings");
    calls.failing.add("recover");
    const { register } = await import("./instrumentation");
    await register();
    expect(calls.logged).toEqual(["startup: recover failed", "job search: move-settings failed"]);
    expect(calls.started).toEqual(expect.arrayContaining([...SCHEDULERS, "move-searches", "coverage", "ping"]));
  });
});
