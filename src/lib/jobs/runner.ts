import "server-only";

import type { z } from "zod";

import { Prisma } from "@/generated/prisma/client";
import { JobStatus } from "@/generated/prisma/enums";
import { ActionError } from "@/lib/action";
import { AiError } from "@/lib/ai/errors";
import { currentUserId, runAs, runAsEveryone } from "@/lib/current-user";
import { JobSearchError } from "@/lib/job-search/errors";
import { logServerError, logServerWarning } from "@/lib/log";
import { prisma } from "@/lib/prisma";
import { takeUse, waitFor } from "@/lib/rate-window";
import { withoutHidden } from "@/lib/without-hidden";

// Long AI tasks run as background jobs (E6-7): the request that starts one
// returns at once with its id, the work goes on in this process, and the
// page follows its named steps (/api/jobs/[id]/events). Progress lives in
// the Job table, so a reloaded page can pick the job up again. Dossier runs
// as a single instance, so an in-process queue is enough.

export type JobContext = {
  /** The job's own id, e.g. to link it to the application it makes. */
  id: string;
  /** Names the step now in progress, e.g. "Reading the posting". */
  step: (name: string) => Promise<void>;
  /** Aborts when the job is cancelled; pass it on to AI calls. */
  signal: AbortSignal;
};

export type JobDefinition<I, R> = {
  type: string;
  input: z.ZodType<I>;
  result: z.ZodType<R>;
  /**
   * Does the work. It may run again on Retry with the same input, so it must
   * write its data idempotently (upsert, or replace in one transaction).
   */
  run: (input: I, context: JobContext) => Promise<R>;
  /**
   * Runs beside the other jobs, outside their limit, because it asks no AI
   * provider: a search across portals (E22-4) shouldn't wait for a letter.
   */
  beside?: boolean;
  /** The job agent's work: only a few run at once, so people asking for something don't wait behind it. */
  background?: boolean;
};

/** What a page learns about a job. */
export type JobView<R = unknown> = {
  id: string;
  type: string;
  status: JobStatus;
  step: string | null;
  error: string | null;
  result: R | null;
};

const JOB_MESSAGES = {
  failed: "Something went wrong while working on this. Try again.",
  interrupted: "hunt restarted before this finished. Try again.",
  cancelled: "Cancelled.",
} as const;

/**
 * How many jobs run at once on the server, by lane. Each person has at most one
 * running in a lane, so no one's queue holds up everyone else's.
 */
const LIMITS = { normal: 6, background: 2, beside: Infinity } as const;
type Lane = keyof typeof LIMITS;

/**
 * How many jobs one person may start in an hour, so no account can keep the
 * server busy. The daily search's background jobs have their own daily caps.
 */
const PER_HOUR = { normal: 60, beside: 60 } as const;
const HOUR_MS = 60 * 60_000;

type Queued = { id: string; userId: string; lane: Lane };

type Listener = (job: JobView) => void;

type RunnerState = {
  definitions: Map<string, JobDefinition<unknown, unknown>>;
  queue: Queued[];
  running: Map<string, Queued & { controller: AbortController }>;
  listeners: Map<string, Set<Listener>>;
};

// On globalThis, so the dev server's hot reloads keep one queue.
const globalForJobs = globalThis as unknown as { jobRunner?: RunnerState };
const state: RunnerState = (globalForJobs.jobRunner ??= {
  definitions: new Map(),
  queue: [],
  running: new Map(),
  listeners: new Map(),
});

const laneOf = (definition: Pick<JobDefinition<never, never>, "beside" | "background"> | undefined): Lane => (definition?.beside ? "beside" : definition?.background ? "background" : "normal");

/** Registers a job type; call at module level where the job is defined. */
export function defineJob<I, R>(definition: JobDefinition<I, R>): JobDefinition<I, R> {
  state.definitions.set(definition.type, definition as JobDefinition<unknown, unknown>);
  return definition;
}

function tooMany(ms: number): ActionError {
  const minutes = Math.ceil(ms / 60_000);
  return new ActionError(`You've started a lot in the last hour. Try again in ${minutes} ${minutes === 1 ? "minute" : "minutes"}.`);
}

/** Refuses before anything is written for a job the person has no room left to start. */
export async function checkJobRoom(lane: keyof typeof PER_HOUR = "normal"): Promise<void> {
  const wait = waitFor(`jobs:${lane}:${await currentUserId()}`, PER_HOUR[lane], HOUR_MS);
  if (wait > 0) throw tooMany(wait);
}

/** Counts a job against the person's hour, refusing when it's used up. */
async function countJob(lane: Lane): Promise<void> {
  if (lane === "background") return;
  const wait = takeUse(`jobs:${lane}:${await currentUserId()}`, PER_HOUR[lane], HOUR_MS);
  if (wait > 0) throw tooMany(wait);
}

const VIEW_FIELDS = { id: true, type: true, status: true, step: true, error: true, result: true } as const;

export async function getJob(id: string): Promise<JobView | null> {
  return prisma.job.findUnique({ where: { id }, select: VIEW_FIELDS });
}

/** The newest job for something on screen, e.g. "application:<id>", to reattach after a reload. */
export async function findLatestJob(key: string): Promise<JobView | null> {
  return prisma.job.findFirst({ where: { key }, orderBy: { createdAt: "desc" }, select: VIEW_FIELDS });
}

/** Jobs for something on screen that are still queued or running, oldest first, with their input. */
export async function findUnfinishedJobs(key: string): Promise<{ id: string; type: string; input: unknown }[]> {
  return prisma.job.findMany({
    where: { key, status: { in: [JobStatus.QUEUED, JobStatus.RUNNING] } },
    orderBy: { createdAt: "asc" },
    select: { id: true, type: true, input: true },
  });
}

export function isFinished(job: Pick<JobView, "status">): boolean {
  return job.status === JobStatus.DONE || job.status === JobStatus.FAILED;
}

/**
 * Queues a job and returns its id right away. A job that works on an
 * application names it, so deleting the application deletes the job too.
 */
export async function startJob<I, R>(
  definition: JobDefinition<I, R>,
  input: NoInfer<I>,
  options: { key?: string; applicationId?: string } = {},
): Promise<string> {
  defineJob(definition);
  const lane = laneOf(definition);
  await countJob(lane);
  const job = await prisma.job.create({
    data: {
      type: definition.type,
      key: options.key,
      applicationId: options.applicationId,
      input: definition.input.parse(input) as Prisma.InputJsonValue,
    },
    select: { id: true, userId: true },
  });
  enqueue({ id: job.id, userId: job.userId, lane });
  return job.id;
}

/** Runs a failed job again, as the same job with the same input. */
export async function retryJob(id: string): Promise<boolean> {
  const job = await prisma.job.findFirst({ where: { id, status: JobStatus.FAILED }, select: { type: true, userId: true } });
  if (!job) return false;
  await import("./definitions");
  const lane = laneOf(state.definitions.get(job.type));
  await countJob(lane);
  // Again only while it's still failed: a second Retry may have got there first.
  const { count } = await prisma.job.updateMany({
    where: { id, status: JobStatus.FAILED },
    data: { status: JobStatus.QUEUED, step: null, error: null, result: Prisma.DbNull, startedAt: null, finishedAt: null },
  });
  if (count === 0) return false;
  await notify(id);
  enqueue({ id, userId: job.userId, lane });
  return true;
}

/** Stops a queued or running job; it ends as failed with "Cancelled.". */
export async function cancelJob(id: string): Promise<void> {
  // Someone else's job isn't found, so it can't be stopped.
  if (!(await getJob(id))) return;
  const queued = state.queue.findIndex((job) => job.id === id);
  if (queued >= 0) {
    state.queue.splice(queued, 1);
    await finish(id, { status: JobStatus.FAILED, error: JOB_MESSAGES.cancelled });
    return;
  }
  state.running.get(id)?.controller.abort();
}

/** Stops every queued or running job that works on an application, e.g. before it's deleted. */
export async function cancelApplicationJobs(applicationId: string): Promise<void> {
  const unfinished = await prisma.job.findMany({
    where: { applicationId, status: { in: [JobStatus.QUEUED, JobStatus.RUNNING] } },
    select: { id: true },
  });
  for (const job of unfinished) await cancelJob(job.id);
}

/** Calls `listener` with the job's state after every change; returns how to stop. */
export function subscribeJob(id: string, listener: Listener): () => void {
  const listeners = state.listeners.get(id) ?? new Set();
  listeners.add(listener);
  state.listeners.set(id, listeners);
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) state.listeners.delete(id);
  };
}

async function notify(id: string): Promise<void> {
  const listeners = state.listeners.get(id);
  if (!listeners?.size) return;
  const job = await getJob(id);
  if (job) for (const listener of listeners) listener(job);
}

/** Records how a job ended; one deleted meanwhile (its application, a discarded import) just ends. */
async function finish(
  id: string,
  data: { status: JobStatus; result?: Prisma.InputJsonValue; error?: string },
): Promise<void> {
  const { count } = await prisma.job.updateMany({ where: { id }, data: { ...data, finishedAt: new Date() } });
  if (count > 0) await notify(id);
}

function enqueue(job: Queued): void {
  if (!state.queue.some((queued) => queued.id === job.id)) state.queue.push(job);
  pump();
}

/** Starts what there's room for, in the order it was asked for. */
function pump(): void {
  for (const job of [...state.queue]) {
    const running = [...state.running.values()].filter((other) => other.lane === job.lane);
    if (running.length >= LIMITS[job.lane] || running.some((other) => other.userId === job.userId)) continue;
    state.queue.splice(state.queue.indexOf(job), 1);
    const controller = new AbortController();
    state.running.set(job.id, { ...job, controller });
    void runAs(job.userId, () => execute(job.id, controller)).finally(() => {
      state.running.delete(job.id);
      pump();
    });
  }
}

async function execute(id: string, controller: AbortController): Promise<void> {
  let type: string | undefined;
  try {
    const job = await prisma.job.update({
      where: { id },
      data: { status: JobStatus.RUNNING, startedAt: new Date() },
      select: { type: true, input: true },
    });
    type = job.type;
    await notify(id);
    // Job types register when their module loads; make sure they all have.
    await import("./definitions");
    const definition = state.definitions.get(job.type);
    if (!definition) throw new Error(`No job type "${job.type}" is defined.`);

    const result = await definition.run(definition.input.parse(job.input), {
      id,
      signal: controller.signal,
      step: async (name) => {
        // Deleted meanwhile: there's no one left to do it for.
        const { count } = await prisma.job.updateMany({ where: { id }, data: { step: name } });
        if (count === 0) controller.abort();
        else await notify(id);
      },
    });
    // A NUL character can't be saved; the schema checks the result without them, as it will be saved.
    await finish(id, { status: JobStatus.DONE, result: definition.result.parse(withoutHidden(result)) as Prisma.InputJsonValue });
  } catch (error) {
    // These errors are written for the person to read (what to do, or why it can't be done); anything else is logged and kept vague.
    const known = error instanceof AiError || error instanceof ActionError || error instanceof JobSearchError;
    const message = controller.signal.aborted ? JOB_MESSAGES.cancelled : known ? error.message : JOB_MESSAGES.failed;
    if (!known && !controller.signal.aborted) logServerError(`job ${id}`, error);
    // What kind of AI failure, and the server's status and error type, never its message (public issue 128).
    if (error instanceof AiError && !controller.signal.aborted) {
      logServerWarning(`job ${id}`, `${type ?? "job"} failed: AI ${error.kind}${error.detail ? ` (${error.detail})` : ""}`);
    } else if (!controller.signal.aborted && (error instanceof ActionError || error instanceof JobSearchError)) {
      logServerWarning(`job ${id}`, `${type ?? "job"} failed: ${error.name}${error instanceof JobSearchError && error.detail ? ` (${error.detail})` : ""}`);
    }
    await finish(id, { status: JobStatus.FAILED, error: message }).catch((cause: unknown) => logServerError(`job ${id}`, cause));
  }
}

/**
 * Called once at startup. A job a previous process left running can't finish:
 * it's marked failed and the page offers Retry. One it left queued never
 * started, so nothing is lost by running it now: it goes back in the queue.
 * Returns how many jobs it dealt with.
 */
export async function recoverInterruptedJobs(): Promise<number> {
  const { failed, waiting } = await runAsEveryone(async () => ({
    failed: (
      await prisma.job.updateMany({
        where: { status: JobStatus.RUNNING },
        data: { status: JobStatus.FAILED, error: JOB_MESSAGES.interrupted, finishedAt: new Date() },
      })
    ).count,
    waiting: await prisma.job.findMany({ where: { status: JobStatus.QUEUED }, orderBy: { createdAt: "asc" }, select: { id: true, type: true, userId: true } }),
  }));
  if (waiting.length === 0) return failed;
  await import("./definitions");
  let requeued = 0;
  let unknown = 0;
  for (const job of waiting) {
    const definition = state.definitions.get(job.type);
    if (!definition) {
      // A job type this version doesn't know: it can't run, so it fails like an interrupted one.
      await runAs(job.userId, () => finish(job.id, { status: JobStatus.FAILED, error: JOB_MESSAGES.interrupted }));
      unknown++;
      continue;
    }
    enqueue({ id: job.id, userId: job.userId, lane: laneOf(definition) });
    requeued++;
  }
  return failed + unknown + requeued;
}
