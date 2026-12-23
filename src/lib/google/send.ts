import "server-only";

import { Prisma } from "@/generated/prisma/client";
import { ApplicationStatus, DocumentKind, EmailDirection, SentVia } from "@/generated/prisma/enums";
import { unitsSchema } from "@/lib/application-data";
import { emailAddresses, emailParts } from "@/lib/application-email";
import { messageDraftSchema } from "@/lib/message-draft";
import { resolveFileName } from "@/lib/file-name";
import { renderPdf } from "@/lib/pdf/render";
import { prisma } from "@/lib/prisma";
import { loadProfileName } from "@/lib/profile-data";
import { loadSettings } from "@/lib/settings-data";
import { applyStatusChange } from "@/lib/status-changes";

import { deliver, requireSendingRoute } from "@/lib/mail/route";

import { logServerError } from "@/lib/log";

import { GoogleError } from "./errors";
import { fromLine, type Attachment } from "./mime";

// Sending through Gmail (E15-2): the application's email with its PDFs, and
// answers to employers in their thread. Each send is asked for by the user,
// or by autopilot for an application the user let it send (src/lib/autopilot).
// hunt: or through the mailbox in Settings → Mailbox when Gmail isn't
// connected (mail/route.ts).

export const PRINTED = [
  { kind: DocumentKind.RESUME, path: "resume" },
  { kind: DocumentKind.COVER_LETTER, path: "letter" },
] as const;

/** "Jane Doe <jane@gmail.com>", from the profile's name and the account. */
async function sender(address: string): Promise<string> {
  return fromLine(await loadProfileName(), address);
}

/**
 * What happens after a message has gone out: keeping it in hunt's records. If
 * that fails the message is still sent, so the failure must not read as "it
 * didn't go": the person would press Send again and the employer would get it
 * twice. The log has the real error; the message says what to check.
 */
async function recordSent<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    logServerError("sent, but not recorded", error);
    throw new GoogleError("unavailable", "The email was sent, but hunt couldn't save it in its records. Don't send it again: check your Sent folder, and mark the application as sent yourself if it needs it.", "recording after delivery failed");
  }
}

export type SentApplication = { threadId: string; eventId: string | null; attachments: string[] };

/**
 * Sends the application's email from the connected account, with the
 * tailored resume and cover letter attached, keeps the thread to watch for
 * replies, and moves a draft to Sent.
 */
export async function sendApplicationEmail(applicationId: string, { by = null }: { by?: "autopilot" | null } = {}): Promise<SentApplication> {
  const route = await requireSendingRoute();
  const application = await prisma.application.findUnique({ where: { id: applicationId }, include: { documents: { select: { kind: true, units: true } } } });
  if (!application) throw new GoogleError("unavailable", "That application no longer exists.");

  const units = unitsSchema.safeParse(application.documents.find((document) => document.kind === DocumentKind.EMAIL)?.units);
  if (!units.success) throw new GoogleError("unavailable", "Write the email first.");
  const { to, subject, body } = emailParts(units.data);
  if (emailAddresses(to).length === 0) throw new GoogleError("unavailable", "Add who it's to first: the posting doesn't give an address.");
  if (!subject.trim() || !body.trim()) throw new GoogleError("unavailable", "The email needs a subject and a message.");

  const [name, settings] = await Promise.all([loadProfileName(), loadSettings()]);
  const attachments: Attachment[] = [];
  for (const { kind, path } of PRINTED) {
    if (!application.documents.some((document) => document.kind === kind)) continue;
    attachments.push({
      fileName: resolveFileName(settings.fileNamePattern, { name, company: application.company, role: application.role, doc: kind, date: new Date() }),
      contentType: "application/pdf",
      data: await renderPdf(`/print/${path}/${applicationId}`),
    });
  }

  const from = await sender(route.address);
  const sent = await deliver(route, { from, to, subject, body, attachments });
  return recordSent(async () => {
    await prisma.$transaction([
      prisma.application.update({ where: { id: applicationId }, data: { emailThreadId: sent.threadId } }),
      prisma.emailMessage.upsert({
        where: { gmailId: sent.id },
        create: {
          gmailId: sent.id,
          threadId: sent.threadId,
          applicationId,
          direction: EmailDirection.OUTGOING,
          fromName: name.trim(),
          fromAddress: route.address.toLowerCase(),
          toAddress: to,
          subject,
          body,
          sentAt: new Date(),
          handledAt: new Date(),
        },
        update: {},
      }),
    ]);

    let eventId: string | null = null;
    if (application.status === ApplicationStatus.DRAFT) {
      const change = await applyStatusChange(prisma, applicationId, ApplicationStatus.SENT, new Date(), { sentVia: route.kind === "gmail" ? SentVia.GMAIL : SentVia.EMAIL, by });
      if (change.outcome === "changed") eventId = change.event.id;
    }
    return { threadId: sent.threadId, eventId, attachments: attachments.map((file) => file.fileName) };
  });
}

/** "Re: …", unless it already is. */
const replySubject = (subject: string) => (/^\s*(re|aw|sv|antw)\s*:/i.test(subject) ? subject.trim() : `Re: ${subject.trim()}`);

/** Sends the answer to an employer's mail in its thread, and marks the mail as answered. */
export async function sendReply(emailId: string, body: string): Promise<{ applicationId: string | null }> {
  const route = await requireSendingRoute();
  const email = await prisma.emailMessage.findUnique({ where: { id: emailId } });
  if (!email) throw new GoogleError("unavailable", "That email is no longer in hunt.");
  if (!body.trim()) throw new GoogleError("unavailable", "Write the answer first.");
  if (/\[…\]|\[\.\.\.\]/.test(body)) throw new GoogleError("unavailable", "Fill in the parts marked […] first.");

  const to = email.fromName ? `${email.fromName.replace(/[<>"]/g, "")} <${email.fromAddress}>` : email.fromAddress;
  const subject = replySubject(email.subject);
  const sent = await deliver(route, { from: await sender(route.address), to, subject, body, inReplyTo: email.messageId || undefined }, { threadId: email.threadId });
  await recordSent(async () => prisma.$transaction([
    prisma.emailMessage.update({ where: { id: emailId }, data: { handledAt: new Date(), replyDraft: "", replyGaps: [] } }),
    prisma.emailMessage.upsert({
      where: { gmailId: sent.id },
      create: {
        gmailId: sent.id,
        threadId: sent.threadId,
        applicationId: email.applicationId,
        direction: EmailDirection.OUTGOING,
        fromName: (await loadProfileName()).trim(),
        fromAddress: route.address.toLowerCase(),
        toAddress: to,
        subject,
        body,
        sentAt: new Date(),
        handledAt: new Date(),
      },
      update: {},
    }),
  ]));
  return { applicationId: email.applicationId };
}

/**
 * "Send reply" on a drafted message (E30-7, E30-8): in the application's
 * Gmail thread, as an answer to its latest mail, after the confirmation.
 * It's kept as sent mail, which restarts "Quiet for", and the draft goes.
 */
export async function sendApplicationMessage(applicationId: string): Promise<void> {
  const route = await requireSendingRoute();
  const application = await prisma.application.findUnique({ where: { id: applicationId }, select: { emailThreadId: true, messageDraft: true } });
  const draft = messageDraftSchema.safeParse(application?.messageDraft);
  if (!application || !draft.success) throw new GoogleError("unavailable", "There's no message to send. Draft it again.");
  if (!application.emailThreadId) throw new GoogleError("unavailable", "It went out without hunt, so there's no thread to answer in. Copy it into your mail app instead.");
  const body = draft.data.body.trim();
  if (!body) throw new GoogleError("unavailable", "Write the message first.");
  if (/\[…\]|\[\.\.\.\]/.test(body)) throw new GoogleError("unavailable", "Fill in the parts marked […] first.");

  // Their latest mail, or else ours, in the thread.
  const thread = await prisma.emailMessage.findMany({ where: { threadId: application.emailThreadId }, orderBy: { sentAt: "desc" } });
  const latest = thread.find((email) => email.direction === EmailDirection.INCOMING) ?? thread[0];
  if (!latest) throw new GoogleError("unavailable", "The thread isn't in hunt yet. Check for mail in the inbox first.");
  const to = latest.direction === EmailDirection.INCOMING ? (latest.fromName ? `${latest.fromName.replace(/[<>"]/g, "")} <${latest.fromAddress}>` : latest.fromAddress) : latest.toAddress;
  const subject = replySubject(latest.subject);
  const threadId = application.emailThreadId;
  const sent = await deliver(route, { from: await sender(route.address), to, subject, body, inReplyTo: latest.messageId || undefined }, { threadId });
  await recordSent(async () => prisma.$transaction([
    prisma.emailMessage.updateMany({ where: { threadId, direction: EmailDirection.INCOMING, handledAt: null }, data: { handledAt: new Date() } }),
    prisma.emailMessage.upsert({
      where: { gmailId: sent.id },
      create: {
        gmailId: sent.id,
        threadId: sent.threadId,
        applicationId,
        direction: EmailDirection.OUTGOING,
        fromName: (await loadProfileName()).trim(),
        fromAddress: route.address.toLowerCase(),
        toAddress: to,
        subject,
        body,
        sentAt: new Date(),
        handledAt: new Date(),
      },
      update: {},
    }),
    prisma.application.update({ where: { id: applicationId }, data: { messageDraft: Prisma.DbNull } }),
  ]));
}
