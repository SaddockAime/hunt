import "server-only";

import { z } from "zod";

import { ApplicationStatus, EmailDirection } from "@/generated/prisma/enums";
import { getAiProvider } from "@/lib/ai";
import { loadTaskOptions } from "@/lib/ai/task-options";
import { classifyReply } from "@/lib/ai/tasks";
import { worthSuggesting } from "@/lib/google/matching";
import { emit } from "@/lib/notifications/notify";
import { prisma } from "@/lib/prisma";
import { loadSettings } from "@/lib/settings-data";
import { lastKnownTimeZone } from "@/lib/time-zone";

// What the inbox checks do with a kept reply, whichever mailbox it came from
// (Gmail's, google/sync.ts, or the one in Settings → Mailbox, mail/sync.ts):
// the AI reads it, and "A reply arrived" says who wrote about which application.

export const questionsSchema = z.array(z.string());

/**
 * Has the AI read a kept mail: what it is, what it asks, and the status it
 * suggests. A mail linked by the company's domain or name only (`tentative`)
 * that's clearly about something else, another position or no application
 * at all, is unlinked with the rest of its thread, to wait for a look
 * (public issue 65).
 */
export async function readReply(emailId: string, signal?: AbortSignal, { tentative = false }: { tentative?: boolean } = {}): Promise<void> {
  const email = await prisma.emailMessage.findUniqueOrThrow({
    where: { id: emailId },
    include: { application: { select: { company: true, role: true, status: true } } },
  });
  const [provider, options, settings] = await Promise.all([getAiProvider(), loadTaskOptions(), loadSettings()]);
  const { data, promptVersion } = await classifyReply(
    provider,
    {
      from: [email.fromName, `<${email.fromAddress}>`].filter(Boolean).join(" "),
      subject: email.subject,
      body: email.body,
      sentAt: email.sentAt,
      // Never the server's own zone: in a container that's UTC, which read "13:00" two hours off.
      timeZone: settings.workTimeZone ?? (await lastKnownTimeZone()),
      application: email.application ? [email.application.role, email.application.company].filter(Boolean).join(" at ") : null,
    },
    { ...options, signal },
  );
  const current = email.application?.status ?? ApplicationStatus.SENT;
  const unlink = tentative && email.applicationId !== null && data.unrelated;
  // One suggestion per application, the newest mail's (#358): this one replaces older ones, and a newer one wins over it.
  const suggests = !unlink && email.application !== null && worthSuggesting(current, data.suggestedStatus);
  const newerSuggestion =
    suggests && email.applicationId
      ? await prisma.emailMessage.count({ where: { applicationId: email.applicationId, id: { not: emailId }, suggestedStatus: { not: null }, sentAt: { gt: email.sentAt } } })
      : 0;
  const suggested = suggests && newerSuggestion === 0 ? data.suggestedStatus : null;
  await prisma.$transaction([
    prisma.emailMessage.update({
      where: { id: emailId },
      data: {
        ...(unlink ? { applicationId: null } : {}),
        kind: data.kind,
        summary: data.summary,
        questions: data.questions,
        suggestedStatus: suggested,
        confirmedAt: data.confirmedAt,
        classifiedWith: promptVersion,
        // Acknowledgements and rejections need no answer.
        ...(data.kind === "ACKNOWLEDGEMENT" || data.kind === "REJECTION" ? { handledAt: new Date() } : {}),
      },
    }),
    // An offer fills in the application's, unless it has one already (E30-7).
    ...(data.offer && email.applicationId && !unlink
      ? [prisma.offer.upsert({ where: { applicationId: email.applicationId }, create: { applicationId: email.applicationId, ...data.offer, fromEmailId: emailId }, update: {} })]
      : []),
    ...(suggested && email.applicationId
      ? [prisma.emailMessage.updateMany({ where: { applicationId: email.applicationId, id: { not: emailId }, suggestedStatus: { not: null } }, data: { suggestedStatus: null } })]
      : []),
    // The thread was linked through this mail, so the rest of it goes with it.
    ...(unlink ? [prisma.emailMessage.updateMany({ where: { threadId: email.threadId, applicationId: email.applicationId }, data: { applicationId: null, suggestedStatus: null } })] : []),
  ]);
}

/** "A reply arrived" for each kept reply still linked to an application once read: who, and about which. */
export async function emitReplies(ids: readonly string[]): Promise<void> {
  if (ids.length === 0) return;
  const replies = await prisma.emailMessage.findMany({
    where: { id: { in: [...ids] }, applicationId: { not: null }, direction: EmailDirection.INCOMING },
    select: { fromName: true, fromAddress: true, application: { select: { id: true, title: true, role: true, company: true } } },
  });
  for (const reply of replies) {
    if (!reply.application) continue;
    const { id, title, role, company } = reply.application;
    await emit("reply.arrived", { applicationId: id, from: reply.fromName.trim() || reply.fromAddress, title: role.trim() || title.trim() || "your application", company: company.trim() });
  }
}
