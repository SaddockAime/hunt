"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { action, ActionError } from "@/lib/action";
import { prisma } from "@/lib/prisma";
import { COVERS } from "@/lib/posting-coverage";
import { AUTOPILOT_MAX_PER_DAY, AUTOPILOT_UNDO_MINUTES } from "@/lib/settings";
import { loadSettings, saveSettings } from "@/lib/settings-data";

import { showForm } from "./form/desktop";
import { allowAutopilot, readReport, retrySend, sendNow, stopAllQueued, stopSend } from "./queue";

// hunt: autopilot's buttons: its settings, and Stop, Send now, Try again, "Let autopilot send it" and
// "Finish it yourself" on an application.

const refreshEverything = () => revalidatePath("/", "layout");
const id = z.object({ id: z.string().min(1) });

/** Settings → Job agent → Autopilot. Turning it on needs the "I understand" tick; turning it off stops what's queued. */
export const saveAutopilotSettings = action(
  z.object({
    on: z.boolean().optional(),
    accepted: z.boolean().optional(),
    sites: z.boolean().optional(),
    privacy: z.boolean().optional(),
    dailyCap: z.number().int().min(1).max(AUTOPILOT_MAX_PER_DAY).optional(),
    covers: z.enum(COVERS).optional(),
    undoMinutes: z
      .number()
      .refine((minutes) => (AUTOPILOT_UNDO_MINUTES as readonly number[]).includes(minutes))
      .optional(),
  }),
  async ({ on, accepted, sites, privacy, dailyCap, covers, undoMinutes }, { toast }) => {
    const settings = await loadSettings();
    const now = new Date().toISOString();
    const acceptedAt = accepted === undefined ? settings.autopilotAcceptedAt : accepted ? (settings.autopilotAcceptedAt ?? now) : null;
    if (on && !acceptedAt) throw new ActionError("Tick “I understand” first.");
    const turningOn = on === true && !settings.autopilotOn;
    await saveSettings({
      autopilotAcceptedAt: acceptedAt,
      ...(on === undefined ? {} : { autopilotOn: on }),
      // Approvals count from the moment it's turned on, never from before.
      ...(turningOn ? { autopilotSince: now } : {}),
      ...(sites === undefined ? {} : { autopilotSites: sites }),
      ...(privacy === undefined ? {} : { autopilotPrivacy: privacy }),
      ...(dailyCap === undefined ? {} : { autopilotDailyCap: dailyCap }),
      ...(covers === undefined ? {} : { autopilotCovers: covers }),
      ...(undoMinutes === undefined ? {} : { autopilotUndoMinutes: undoMinutes }),
    });
    if (on === false && settings.autopilotOn) {
      const stopped = await stopAllQueued();
      toast(stopped > 0 ? `Autopilot is off. ${stopped === 1 ? "The send that was waiting was" : `${stopped} sends that were waiting were`} stopped.` : "Autopilot is off.");
    } else if (turningOn) toast("Autopilot is on. It sends what you approve from now on, each after a wait you can stop.");
    refreshEverything();
    return null;
  },
);

/** "Stop" on a send that's waiting. */
export const stopAutopilotSend = action(id, async ({ id: applicationId }, { toast }) => {
  const result = await stopSend(applicationId);
  if (result === "sending") throw new ActionError("Too late: it's going out right now.");
  refreshEverything();
  toast(result === "stopped" ? "Stopped. It stays a draft for you to send." : "Nothing was waiting to go.");
  return null;
});

/** "Send now" on a send that's waiting: it goes at the next check, within half a minute. */
export const sendAutopilotNow = action(id, async ({ id: applicationId }, { toast }) => {
  if (!(await sendNow(applicationId))) throw new ActionError("Nothing is waiting to go.");
  refreshEverything();
  toast("It goes out within half a minute.");
  return null;
});

/** "Let autopilot try again", once the user fixed what it waited for. */
export const retryAutopilotSend = action(id, async ({ id: applicationId }, { toast }) => {
  await retrySend(applicationId);
  refreshEverything();
  toast("Autopilot will try again, after the usual wait.");
  return null;
});

/** "Let autopilot send it": the user's yes for one draft. */
export const letAutopilotSend = action(id, async ({ id: applicationId }, { toast }) => {
  if (!(await loadSettings()).autopilotOn) throw new ActionError("Autopilot is off. Turn it on in Settings → Job agent first.");
  await allowAutopilot(applicationId);
  refreshEverything();
  toast("Autopilot will send it, after the usual wait you can stop.");
  return null;
});

/** "Finish it yourself": the form autopilot filled in, in the desktop app's window. */
export const showAutopilotForm = action(id, async ({ id: applicationId }) => {
  const row = await prisma.autopilotSend.findUnique({ where: { applicationId } });
  if (!row || !readReport(row).kept) throw new ActionError("That form isn't open any more. Apply on their site yourself.");
  if (!(await showForm(row.id))) throw new ActionError("That form was closed after a while. Apply on their site yourself.");
  return null;
});
