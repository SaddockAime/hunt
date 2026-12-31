import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

import { ActionError } from "@/lib/action";
import { AiError } from "@/lib/ai/errors";
import { runAs } from "@/lib/current-user";
import { JobSearchError } from "@/lib/job-search/errors";
import { createTestClient, resetDatabase } from "@/test/db";

import { cancelApplicationJobs, cancelJob, checkJobRoom, defineJob, getJob, recoverInterruptedJobs, retryJob, startJob, subscribeJob } from "./runner";

const db = vi.hoisted(() => ({ client: undefined as ReturnType<typeof createTestClient> | undefined }));
vi.mock("@/lib/prisma", async () => {
  const { createTestClient } = await import("@/test/db");
  db.client = createTestClient();
  return { prisma: db.client };
});
vi.spyOn(console, "error").mockImplementation(() => {});
vi.spyOn(console, "warn").mockImplementation(() => {});

const prisma = () => db.client!;

/** Waits until `check` passes, for work that runs in the background. */
async function eventually(check: () => Promise<void>, timeout = 3000) {
  const started = Date.now();
  for (;;) {
    try {
      return await check();
    } catch (error) {
      if (Date.now() - started > timeout) throw error;
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
  }
}
const status = async (id: string) => expect((await getJob(id))?.status);

// A job whose run waits until the test lets it go.
const gates = new Map<string, () => void>();
const gated = defineJob({
  type: "test-gated",
  input: z.object({ name: z.string(), fail: z.enum(["no", "error", "ai", "action", "search"]).default("no") }),
  result: z.object({ greeting: z.string() }),
  async run({ name, fail }, { step, signal }) {
    await step("Waiting");
    await new Promise<void>((resolve, reject) => {
      // Cancelled while reporting its step: the abort event has already fired.
      if (signal.aborted) return reject(signal.reason);
      gates.set(name, resolve);
      signal.addEventListener("abort", () => reject(signal.reason));
    });
    await step("Greeting");
    if (fail === "error") throw new Error("database exploded: secret details");
    if (fail === "ai") throw AiError.of("unreachable", "ECONNREFUSED");
    if (fail === "action") throw new ActionError("That posting is no longer in the agent's queue.");
    if (fail === "search") throw new JobSearchError("unavailable", "The portal didn't answer. Try again later.", "adzuna: 503");
    return { greeting: `Hello, ${name}` };
  },
});
const release = (name: string) => eventually(async () => {
  const open = gates.get(name);
  expect(open).toBeDefined();
  gates.delete(name);
  open!();
});

// The runner loads every job type before its first job: on a busy machine that alone outlasts the waits below.
beforeAll(() => import("./definitions"), 60_000);
beforeEach(async () => {
  await resetDatabase(prisma());
  await prisma().user.create({ data: { id: "other", email: "other@example.org", passwordHash: "" } });
});
afterAll(() => prisma().$disconnect());

describe("the job runner", () => {
  it("runs a job in the background with named steps and keeps its result (E6-7)", async () => {
    const seen: string[] = [];
    const id = await startJob(gated, { name: "Jane", fail: "no" }, { key: "application:1" });
    const stop = subscribeJob(id, (job) => seen.push(`${job.status}${job.step ? ` · ${job.step}` : ""}`));
    await eventually(async () => (await status(id)).toBe("RUNNING"));
    await release("Jane");
    await eventually(async () => (await status(id)).toBe("DONE"));
    // The page hears of it just after it's saved.
    await eventually(async () => expect(seen.at(-1)).toBe("DONE · Greeting"));
    stop();
    expect(await getJob(id)).toMatchObject({ step: "Greeting", error: null, result: { greeting: "Hello, Jane" } });
    expect(seen).toContain("RUNNING · Waiting");
    const row = await prisma().job.findUniqueOrThrow({ where: { id } });
    expect(row).toMatchObject({ type: "test-gated", key: "application:1", input: { name: "Jane", fail: "no" } });
    expect(row.startedAt).not.toBeNull();
    expect(row.finishedAt).not.toBeNull();
  });

  it("saves a result whose text holds a NUL character, which PostgreSQL's jsonb refuses", async () => {
    const nul = defineJob({
      type: "test-nul",
      input: z.object({}),
      result: z.object({
        text: z.string(),
        list: z.array(z.string()),
        nested: z.object({ deep: z.array(z.object({ note: z.string().nullable(), count: z.number() })) }),
      }),
      run: async () => ({
        text: "a\u0000b",
        list: ["\u0000", "c\\u0000d"],
        nested: { deep: [{ note: "x\u0000", count: 2 }, { note: null, count: 0 }] },
      }),
    });
    const id = await startJob(nul, {});
    await eventually(async () => (await status(id)).toBe("DONE"));
    // A literal backslash-u-0-0-0-0 in the text is not a NUL and stays; null and numbers are untouched.
    expect((await getJob(id))?.result).toEqual({
      text: "ab",
      list: ["", "c\\u0000d"],
      nested: { deep: [{ note: "x", count: 2 }, { note: null, count: 0 }] },
    });
  });

  it("checks a result's schema on the text without its NUL characters", async () => {
    const lone = defineJob({
      type: "test-nul-lone",
      input: z.object({}),
      result: z.object({ text: z.string().min(1) }),
      run: async () => ({ text: "\u0000" }),
    });
    const id = await startJob(lone, {});
    await eventually(async () => (await status(id)).toBe("FAILED"));
  });

  it("keeps AI errors' plain words and hides everything else", async () => {
    const ai = await startJob(gated, { name: "Ai", fail: "ai" });
    const other = await startJob(gated, { name: "Other", fail: "error" });
    await release("Ai");
    await eventually(async () => (await status(ai)).toBe("FAILED"));
    await release("Other");
    await eventually(async () => (await status(other)).toBe("FAILED"));
    expect((await getJob(ai))?.error).toBe("Couldn't reach the server. Check the address and that it's running.");
    expect((await getJob(other))?.error).toBe("Something went wrong while working on this. Try again.");
     // The kind and the server's status for the log, which the page leaves out (public issue 128).
    expect(console.warn).toHaveBeenCalledWith(`[job ${ai}] test-gated failed: AI unreachable (ECONNREFUSED)`);
  });

  it("retries a failed job as the same job, without a duplicate", async () => {
    const id = await startJob(gated, { name: "Retry", fail: "ai" });
    await release("Retry");
    await eventually(async () => (await status(id)).toBe("FAILED"));
    expect(await retryJob(id)).toBe(true);
    await eventually(async () => (await status(id)).toBe("RUNNING"));
    expect(await retryJob(id)).toBe(false);
    await release("Retry");
    await eventually(async () => (await status(id)).toBe("FAILED"));
    expect(await prisma().job.count()).toBe(1);
  });

  it("runs one job at a time for each person, so no one waits behind another's (hunt)", async () => {
    const first = await startJob(gated, { name: "First", fail: "no" });
    const second = await startJob(gated, { name: "Second", fail: "no" });
    const theirs = await runAs("other", () => startJob(gated, { name: "Theirs", fail: "no" }));
    const theirStatus = () => runAs("other", async () => (await getJob(theirs))?.status);
    await eventually(async () => {
      (await status(first)).toBe("RUNNING");
      expect(await theirStatus()).toBe("RUNNING");
    });
    (await status(second)).toBe("QUEUED");
    await release("First");
    await eventually(async () => (await status(second)).toBe("RUNNING"));
    await release("Second");
    await release("Theirs");
    await eventually(async () => {
      (await status(second)).toBe("DONE");
      expect(await theirStatus()).toBe("DONE");
    });
  });

  it("doesn't let a person see, retry or stop another's job (hunt)", async () => {
    const id = await startJob(gated, { name: "Private", fail: "no" });
    await eventually(async () => (await status(id)).toBe("RUNNING"));
    await runAs("other", async () => {
      expect(await getJob(id)).toBeNull();
      expect(await retryJob(id)).toBe(false);
      await cancelJob(id);
    });
    await release("Private");
    await eventually(async () => (await status(id)).toBe("DONE"));
  });

  it("lets a person start 60 jobs an hour, and no more (hunt)", async () => {
    const quick = defineJob({ type: "test-quick", input: z.object({}), result: z.object({}), run: async () => ({}) });
    await prisma().user.create({ data: { id: "busy", email: "busy@example.org", passwordHash: "" } });
    await runAs("busy", async () => {
      for (let started = 0; started < 60; started++) await startJob(quick, {});
      const refused = "You've started a lot in the last hour. Try again in 60 minutes.";
      await expect(startJob(quick, {})).rejects.toThrow(refused);
      await expect(checkJobRoom()).rejects.toThrow(refused);
      expect(await prisma().job.count()).toBe(60);
      await eventually(async () => expect(await prisma().job.count({ where: { status: "DONE" } })).toBe(60));
      // A Retry is another start.
      const failed = await prisma().job.create({ data: { type: "test-quick", input: {}, status: "FAILED" } });
      await expect(retryJob(failed.id)).rejects.toThrow(refused);
      expect((await getJob(failed.id))?.status).toBe("FAILED");
    });
    // Someone else's count is their own.
    await expect(checkJobRoom()).resolves.toBeUndefined();
  });

  it("cancels an application's unfinished jobs, and only those", async () => {
    await prisma().application.createMany({ data: [{ id: "app-1" }, { id: "app-2" }] });
    const running = await startJob(gated, { name: "Mine", fail: "no" }, { applicationId: "app-1" });
    const queued = await startJob(gated, { name: "Mine too", fail: "no" }, { applicationId: "app-1" });
    const other = await startJob(gated, { name: "Theirs", fail: "no" }, { applicationId: "app-2" });
    await eventually(async () => (await status(running)).toBe("RUNNING"));
    await cancelApplicationJobs("app-1");
    await eventually(async () => {
      expect(await getJob(running)).toMatchObject({ status: "FAILED", error: "Cancelled." });
      expect(await getJob(queued)).toMatchObject({ status: "FAILED", error: "Cancelled." });
    });
    expect(await prisma().job.findUniqueOrThrow({ where: { id: other } })).toMatchObject({ applicationId: "app-2" });
    await eventually(async () => (await status(other)).toBe("RUNNING"));
    await release("Theirs");
    await eventually(async () => (await status(other)).toBe("DONE"));
  });

  it("ends a job deleted while it runs without an error", async () => {
    const id = await startJob(gated, { name: "Deleted", fail: "no" });
    // Its status says RUNNING before it has got as far as waiting.
    await eventually(async () => expect(gates.has("Deleted")).toBe(true));
    vi.mocked(console.error).mockClear();
    await prisma().job.delete({ where: { id } });
    await release("Deleted");
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(console.error).not.toHaveBeenCalled();
  });

  it("cancels a running or a queued job", async () => {
    const running = await startJob(gated, { name: "Running", fail: "no" });
    const queued = await startJob(gated, { name: "Queued", fail: "no" });
    await eventually(async () => (await status(running)).toBe("RUNNING"));
    await cancelJob(queued);
    await cancelJob(running);
    await eventually(async () => {
      expect(await getJob(running)).toMatchObject({ status: "FAILED", error: "Cancelled." });
      expect(await getJob(queued)).toMatchObject({ status: "FAILED", error: "Cancelled." });
    });
  });

  it("marks a job a previous process left running as failed, so it can be retried, and a type it doesn't know too", async () => {
    await prisma().job.createMany({
      data: [
        { type: "test-gated", status: "RUNNING", input: {} },
        { type: "no-such-type", status: "QUEUED", input: {} },
        { type: "test-gated", status: "DONE", input: {} },
      ],
    });
    expect(await recoverInterruptedJobs()).toBe(2);
    expect(await prisma().job.count({ where: { status: "FAILED", error: "hunt restarted before this finished. Try again." } })).toBe(2);
  });

  it("runs a job a previous process left queued, since it never started", async () => {
    const queued = await prisma().job.create({ data: { type: "test-gated", status: "QUEUED", input: { name: "Left queued", fail: "no" } } });
    expect(await recoverInterruptedJobs()).toBe(1);
    await eventually(async () => (await status(queued.id)).toBe("RUNNING"));
    await release("Left queued");
    await eventually(async () => (await status(queued.id)).toBe("DONE"));
  });

  it("tells the person what an action or a search said, not just that something went wrong", async () => {
    const action = await startJob(gated, { name: "Action", fail: "action" });
    const search = await startJob(gated, { name: "Search", fail: "search" });
    await release("Action");
    await release("Search");
    await eventually(async () => {
      expect(await getJob(action)).toMatchObject({ status: "FAILED", error: "That posting is no longer in the agent's queue." });
      expect(await getJob(search)).toMatchObject({ status: "FAILED", error: "The portal didn't answer. Try again later." });
    });
  });
});
