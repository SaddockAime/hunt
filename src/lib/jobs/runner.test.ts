import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

import { ActionError } from "@/lib/action";
import { currentUserId, runAs } from "@/lib/current-user";

import { checkJobRoom, type JobDefinition, startJob } from "./runner";

// hunt: how many jobs one person may start in an hour. What the runner does
// with them against the database is in runner.db.test.ts.

const db = vi.hoisted(() => ({ job: { create: vi.fn(), update: vi.fn() } }));
vi.mock("@/lib/prisma", () => ({ prisma: db }));

const job = (type: string, options: { beside?: boolean; background?: boolean } = {}): JobDefinition<object, unknown> => ({
  type,
  input: z.object({}),
  result: z.unknown(),
  run: async () => null,
  ...options,
});
const letter = job("letter");
const search = job("search", { beside: true });
const dailySearch = job("daily-search", { background: true });

/** Starts `count` of them as `userId`, one after another. */
const start = (userId: string, definition: JobDefinition<object, unknown>, count = 1) =>
  runAs(userId, async () => {
    for (let index = 0; index < count; index++) await startJob(definition, {});
  });
const room = (userId: string, lane?: "normal" | "beside") => runAs(userId, () => checkJobRoom(lane));
const tooMany = (minutes: string) => `You've started a lot in the last hour. Try again in ${minutes}.`;

beforeAll(() => vi.useFakeTimers({ toFake: ["Date"] }));
afterAll(() => vi.useRealTimers());

beforeEach(() => {
  vi.clearAllMocks();
  vi.setSystemTime(new Date("2026-12-01T10:00:00Z"));
  let made = 0;
  db.job.create.mockImplementation(async () => ({ id: `${await currentUserId()}-${Math.random()}-${made++}`, userId: await currentUserId() }));
  // Never answers, so nothing that's queued gets further than starting.
  db.job.update.mockReturnValue(new Promise(() => {}));
});

// The count is kept for the life of the process, so each test has people of its own.
describe("the jobs one person may start in an hour", () => {
  it("are 60: the next is refused, and nothing is written for it", async () => {
    await start("ada", letter, 60);
    await expect(start("ada", letter)).rejects.toThrow(tooMany("60 minutes"));
    await expect(start("ada", letter)).rejects.toBeInstanceOf(ActionError);
    expect(db.job.create).toHaveBeenCalledTimes(60);
  });

  it("are each person's own", async () => {
    await start("grace", letter, 60);
    await expect(start("alan", letter)).resolves.toBeUndefined();
    await expect(room("alan")).resolves.toBeUndefined();
  });

  it("come back as the hour passes", async () => {
    await start("edsger", letter, 60);
    vi.setSystemTime(new Date("2026-12-01T10:59:30Z"));
    await expect(start("edsger", letter)).rejects.toThrow(tooMany("1 minute"));
    vi.setSystemTime(new Date("2026-12-01T11:00:01Z"));
    await expect(start("edsger", letter)).resolves.toBeUndefined();
  });

  it("are counted apart for the searches that run beside the others", async () => {
    await start("barbara", letter, 60);
    await start("barbara", search, 60);
    await expect(start("barbara", search)).rejects.toThrow(ActionError);
    await expect(room("barbara", "beside")).rejects.toThrow(ActionError);
  });

  it("don't include the daily search's background jobs, which have their own caps", async () => {
    await start("donald", dailySearch, 100);
    await expect(start("donald", letter, 60)).resolves.toBeUndefined();
    await expect(start("donald", dailySearch)).resolves.toBeUndefined();
  });

  it("can be asked about first, without using one up", async () => {
    for (let index = 0; index < 100; index++) await room("frances");
    await start("frances", letter, 60);
    await expect(room("frances")).rejects.toThrow(tooMany("60 minutes"));
    expect(db.job.create).toHaveBeenCalledTimes(60);
  });
});
