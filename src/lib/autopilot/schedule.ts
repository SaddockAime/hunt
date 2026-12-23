import "server-only";

import { logServerError } from "@/lib/log";

import { queueEligible, recoverInterruptedSends } from "./queue";
import { sendDue } from "./send";

// hunt: autopilot's timer, in this process like the job agent's. Every 30 seconds it queues what may
// go, then sends what's due. Nothing is queued or sent while autopilot is off.

const EVERY_MS = 30_000;

const globalForAutopilot = globalThis as unknown as { autopilotTimer?: ReturnType<typeof setInterval> };

async function checkAutopilot(now = new Date()): Promise<void> {
  await queueEligible(now);
  await sendDue(now);
}

/** Starts the timer, once per process, after anything a restart interrupted waits for the user. */
export function startAutopilotSchedule(): void {
  if (globalForAutopilot.autopilotTimer) return;
  const check = () => void checkAutopilot().catch((error: unknown) => logServerError("autopilot", error));
  void recoverInterruptedSends()
    .catch((error: unknown) => logServerError("autopilot", error))
    .then(check);
  globalForAutopilot.autopilotTimer = setInterval(check, EVERY_MS);
  // Don't keep the process alive just for this.
  globalForAutopilot.autopilotTimer.unref?.();
}
