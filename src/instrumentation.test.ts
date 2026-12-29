import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// The server's start-up: one step that fails (the setup code's folder can't be written, a migration breaks)
// is logged and the rest still run, above all the schedulers.

const calls = vi.hoisted(() => ({ started: [] as string[], logged: [] as string[], failing: new Set<string>() }));
const step = (name: string) => () => {
  if (calls.failing.has(name)) throw new Error(`${name} failed`);
  calls.started.push(name);
};
const asyncStep = (name: string) => async () => step(name)();

const accounts = vi.hoisted(() => ({ any: true }));
vi.mock("@/lib/env", () => ({ checkEnvOnStartup: () => {} }));
vi.mock("@/lib/log", () => ({ logServerError: (where: string, error: Error) => calls.logged.push(`${where}: ${error.message}`) }));
vi.mock("@/lib/jobs/runner", () => ({ recoverInterruptedJobs: asyncStep("recover") }));
vi.mock("@/lib/frozen-copy", () => ({ freezeSentApplications: asyncStep("freeze") }));
vi.mock("@/lib/for-each-user", () => ({ forEachUser: async (_where: string, work: () => Promise<unknown>) => void (await work()) }));
vi.mock("@/lib/jobs/retention", () => ({ startJobSweep: step("sweep") }));
vi.mock("@/lib/agent/schedule", () => ({ startAgentSchedule: step("agent") }));
vi.mock("@/lib/notices", () => ({ startNoticeSchedule: step("notices") }));
vi.mock("@/lib/archive", () => ({ startArchiveSchedule: step("archive") }));
vi.mock("@/lib/auth/users", () => ({ hasAccounts: async () => accounts.any }));
vi.mock("@/lib/auth/owner-code", () => ({ makeCode: () => (step("setup-code")(), "1234-5678") }));
vi.mock("@/lib/server-mail", () => ({ publicUrl: () => "https://hunt.example" }));
vi.mock("@/lib/library", () => ({ movePastSearches: async () => (step("move-searches")(), 0), fillMatchKeys: asyncStep("match-keys") }));
vi.mock("@/lib/agent/fill-coverage", () => ({ fillCandidateCoverage: asyncStep("coverage") }));
vi.mock("@/lib/agent/move-in", () => ({ moveAgentFinds: async () => (step("move-finds")(), 0) }));

const SCHEDULERS = ["sweep", "agent", "notices", "archive"];
const MOVES = ["freeze", "move-searches", "match-keys", "coverage", "move-finds"];

beforeEach(() => {
  calls.started = [];
  calls.logged = [];
  calls.failing.clear();
  accounts.any = true;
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
    expect(calls.started).toEqual(["recover", "freeze", ...SCHEDULERS, "move-searches", "match-keys", "coverage", "move-finds"]);
    // There are accounts, so no setup code is made.
    expect(console.info).not.toHaveBeenCalled();
  });

  it("says where to make the first account, and with which code, while there's none", async () => {
    accounts.any = false;
    const { register } = await import("./instrumentation");
    await register();
    expect(console.info).toHaveBeenCalledWith("First run: open https://hunt.example to make the first account. Your setup code: 1234-5678");
  });

  it("starts every scheduler even when the setup code can't be made (EACCES on the data folder)", async () => {
    accounts.any = false;
    calls.failing.add("setup-code");
    const { register } = await import("./instrumentation");
    await register();
    expect(calls.logged).toEqual(["first run: setup-code failed"]);
    expect(calls.started).toEqual(expect.arrayContaining([...SCHEDULERS, ...MOVES]));
  });

  it("starts the archive timer even when a move of old data breaks, and goes on to the later steps", async () => {
    calls.failing.add("move-searches");
    calls.failing.add("recover");
    const { register } = await import("./instrumentation");
    await register();
    expect(calls.logged).toEqual(["startup: recover failed", "job search: move-searches failed"]);
    expect(calls.started).toEqual(expect.arrayContaining([...SCHEDULERS, "freeze", "coverage", "move-finds"]));
  });
});
