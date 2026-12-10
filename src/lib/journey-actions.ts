"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { ReplyKind } from "@/generated/prisma/enums";
import { action, ActionError } from "@/lib/action";
import { getAiProvider } from "@/lib/ai";
import { isAiConfigured } from "@/lib/ai/config";
import { loadTaskOptions } from "@/lib/ai/task-options";
import { classifyReply } from "@/lib/ai/tasks";
import { SUGGESTED_STATUS } from "@/lib/ai/tasks/classify-reply";
import { recordEvent } from "@/lib/application-events";
import { worthSuggesting } from "@/lib/google/matching";
import { prisma } from "@/lib/prisma";
import { loadSettings } from "@/lib/settings-data";
import { lastKnownTimeZone, userTimeZone } from "@/lib/time-zone";

// hunt: what the user logs by hand on an application they sent, so its
// journey is whole without Gmail: a reply that came some other way, and a
// follow-up they sent themselves. Both restart "Quiet for". Nothing here
// sends anything, and nothing changes the status: a reply only offers to.

const GONE = "That application no longer exists.";
const NOT_SENT = "Mark it as sent first: this is for an application that went out.";

/** A logged line that can be taken out again. */
const LOGGED = ["REPLY_LOGGED", "FOLLOW_UP_SENT"];

function refreshEverything() {
  revalidatePath("/", "layout");
}

/** The calendar day a moment falls on in `timeZone`, as "2026-10-22". */
const dayIn = (date: Date, timeZone: string | undefined) => new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(date);

/**
 * "They replied": the kind of reply, the day it came, and its text when the
 * user pastes it. Returns the status that reply would move the application
 * to, if it's further than where it is, for the user to take in one click.
 */
export const logReply = action(
  z.object({
    id: z.string().min(1),
    kind: z.enum(ReplyKind),
    /** The day it came, "2026-10-22". */
    on: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    text: z.string().max(20_000).default(""),
    /** The AI's line on it, when it read the text. */
    summary: z.string().max(500).default(""),
  }),
  async ({ id, kind, on, text, summary }, { toast }) => {
    const application = await prisma.application.findUnique({ where: { id }, select: { status: true, sentAt: true, contactedAt: true } });
    if (!application) throw new ActionError(GONE);
    if (!application.sentAt) throw new ActionError(NOT_SENT);
    const now = new Date();
    const today = dayIn(now, await userTimeZone());
    if (on > today) throw new ActionError("That day hasn't come yet. Choose the day the reply came.");
    // Today's is logged as of now; an earlier day's at midday UTC, which is that day in nearly every time zone.
    const at = on === today ? now : new Date(`${on}T12:00:00Z`);
    if (Number.isNaN(at.getTime())) throw new ActionError("That isn't a date.");

    await prisma.$transaction(async (tx) => {
      await recordEvent(tx, id, "REPLY_LOGGED", { kind, text: text.trim(), summary: summary.trim() }, at);
      // Hearing from them restarts "Quiet for", as a mail from Gmail does.
      if (!application.contactedAt || application.contactedAt < at) await tx.application.update({ where: { id }, data: { contactedAt: at } });
    });
    refreshEverything();
    toast("Reply logged.");
    const suggested = SUGGESTED_STATUS[kind];
    return { suggest: worthSuggesting(application.status, suggested) ? suggested : null };
  },
);

/** "Read it for me": the AI says what a pasted reply is, in one line. Nothing is saved. */
export const readPastedReply = action(z.object({ id: z.string().min(1), text: z.string().trim().min(20, "Paste the reply first.").max(20_000) }), async ({ id, text }) => {
  const application = await prisma.application.findUnique({ where: { id }, select: { company: true, role: true } });
  if (!application) throw new ActionError(GONE);
  if (!(await isAiConfigured())) throw new ActionError("That needs an AI provider. Choose the kind of reply yourself, or set one up in Settings → AI provider.");
  const [provider, options, settings] = await Promise.all([getAiProvider(), loadTaskOptions(), loadSettings()]);
  const { data } = await classifyReply(
    provider,
    {
      from: application.company,
      subject: "",
      body: text,
      sentAt: new Date(),
      timeZone: settings.workTimeZone ?? (await lastKnownTimeZone()),
      application: [application.role, application.company].filter(Boolean).join(" at ") || null,
    },
    options,
  );
  return { kind: data.kind, summary: data.summary };
});

/** "I followed up": the user wrote to them again, outside hunt. "Quiet for" starts again. */
export const logFollowUp = action(z.object({ id: z.string().min(1) }), async ({ id }, { toast }) => {
  const application = await prisma.application.findUnique({ where: { id }, select: { sentAt: true } });
  if (!application) throw new ActionError(GONE);
  if (!application.sentAt) throw new ActionError(NOT_SENT);
  const now = new Date();
  await prisma.$transaction(async (tx) => {
    await recordEvent(tx, id, "FOLLOW_UP_SENT", null, now);
    await tx.application.update({ where: { id }, data: { contactedAt: now } });
  });
  refreshEverything();
  toast("Noted. “Quiet for” starts again from today.");
  return null;
});

/**
 * Takes a logged reply or follow-up out of the record again. When it was
 * the application's latest contact, that goes back to the one before it.
 */
export const removeLogged = action(z.object({ id: z.string().min(1), eventId: z.string().min(1) }), async ({ id, eventId }, { toast }) => {
  await prisma.$transaction(async (tx) => {
    const event = await tx.applicationEvent.findFirst({ where: { id: eventId, applicationId: id, kind: { in: LOGGED } } });
    if (!event) throw new ActionError("That line is already gone.");
    await tx.applicationEvent.delete({ where: { id: event.id } });
    const application = await tx.application.findUnique({ where: { id }, select: { contactedAt: true } });
    if (application?.contactedAt?.getTime() !== event.at.getTime()) return;
    const before = await tx.applicationEvent.findFirst({ where: { applicationId: id, kind: { in: LOGGED } }, orderBy: { at: "desc" }, select: { at: true } });
    await tx.application.update({ where: { id }, data: { contactedAt: before?.at ?? null } });
  });
  refreshEverything();
  toast("Removed.");
  return null;
});
