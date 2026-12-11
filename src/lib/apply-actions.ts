"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { DocumentKind } from "@/generated/prisma/enums";
import { action, ActionError } from "@/lib/action";
import { getAiProvider } from "@/lib/ai";
import { isAiConfigured } from "@/lib/ai/config";
import { loadTaskOptions } from "@/lib/ai/task-options";
import { answerForm } from "@/lib/ai/tasks";
import { MAX_FORM_CHARACTERS } from "@/lib/ai/tasks/answer-form";
import { loadAnswerFacts } from "@/lib/answers-data";
import { extractedOf, unitsSchema } from "@/lib/application-data";
import { emailParts } from "@/lib/application-email";
import { appliedBefore, appliedBeforeLine } from "@/lib/applied-before";
import { defaultFollowUpTemplate, fillFollowUpTemplate, FOLLOW_UP_TEMPLATE_VERSION, followUpSubject } from "@/lib/follow-up-template";
import { knownLanguage } from "@/lib/document-language";
import { profileOfApplication } from "@/lib/frozen-copy";
import type { MessageDraft } from "@/lib/message-draft";
import { prisma } from "@/lib/prisma";
import { loadFactTexts } from "@/lib/profile-data";
import { loadSettings } from "@/lib/settings-data";
import { checkStillOpen, type StillOpen } from "@/lib/still-open";
import { userTimeZone } from "@/lib/time-zone";

// hunt: less typing where the user applies. The day to apply by, changed on
// the application; whether the posting's page still takes applications; what
// was already sent to the same company; a follow-up from the user's own
// template, without AI; and, with AI, draft answers to a form's questions.
// Nothing here sends anything to an employer.

const GONE = "That application no longer exists.";
const id = z.string().min(1);

/** The day to apply by, set, changed or cleared ("") on the application. */
export const saveDeadline = action(z.object({ id, deadline: z.union([z.literal(""), z.iso.date()]) }), async ({ id, deadline }) => {
  const { count } = await prisma.application.updateMany({ where: { id }, data: { deadline: deadline ? new Date(`${deadline}T00:00:00Z`) : null } });
  if (count === 0) throw new ActionError(GONE);
  revalidatePath("/", "layout");
  return { deadline: deadline || null };
});

/**
 * "Still open?": one polite request to the posting's own page (still-open.ts),
 * when the application comes up in the apply session. Without a saved link
 * there's nothing to ask.
 */
export const checkPostingOpen = action(z.object({ id }), async ({ id }): Promise<StillOpen | null> => {
  const application = await prisma.application.findUnique({ where: { id }, select: { postingUrl: true } });
  if (!application) throw new ActionError(GONE);
  if (!/^https?:\/\//i.test(application.postingUrl)) return null;
  return checkStillOpen(application.postingUrl);
});

/** What was already sent to a company, for New application's review: the line to show, or "" when nothing was. */
export const lookUpAppliedBefore = action(z.object({ company: z.string().max(300) }), async ({ company }) => {
  if (!company.trim()) return { line: "", latestId: null };
  const before = await appliedBefore(company);
  return { line: appliedBeforeLine(company, before), latestId: before[0]?.id ?? null };
});

/**
 * A follow-up drafted without AI: the user's template (Settings → Documents),
 * or the default, filled in for this application and kept on it like any
 * drafted message, over one already there. It's only a draft: the user reads
 * it and sends it themselves.
 */
export const draftFollowUpFromTemplate = action(z.object({ id }), async ({ id }): Promise<MessageDraft> => {
  const application = await prisma.application.findUnique({
    where: { id },
    select: { company: true, role: true, title: true, language: true, sentAt: true, frozen: true, profileId: true, documents: { where: { kind: DocumentKind.EMAIL }, select: { units: true } } },
  });
  if (!application) throw new ActionError(GONE);
  if (!application.sentAt) throw new ActionError("Mark it as sent first: a follow-up is for an application that went out.");
  const [settings, profile, timeZone] = await Promise.all([loadSettings(), profileOfApplication(application.frozen, application.profileId), userTimeZone()]);
  const role = application.role.trim() || application.title.trim();
  // hunt: in the application's language, the default and the date too, where hunt has one.
  const language = application.language || settings.docLanguage;
  const locale = knownLanguage(language)?.tag;
  const body = fillFollowUpTemplate(
    settings.followUpTemplate?.trim() || defaultFollowUpTemplate(language),
    {
      company: application.company,
      role,
      name: profile.basics.name,
      // "2 November 2026" ("2 novembre 2026"), in the user's time zone.
      date: new Intl.DateTimeFormat(!locale || locale === "en" ? "en-GB" : locale, { day: "numeric", month: "long", year: "numeric", timeZone }).format(application.sentAt),
    },
    language,
  );
  // To whoever the application's email went to, when there is one.
  const units = unitsSchema.safeParse(application.documents[0]?.units);
  const draft: MessageDraft = { kind: "follow-up", to: units.success ? emailParts(units.data).to : "", subject: followUpSubject(role, language), body, writtenWith: FOLLOW_UP_TEMPLATE_VERSION, at: new Date().toISOString() };
  await prisma.application.update({ where: { id }, data: { messageDraft: draft } });
  revalidatePath(`/applications/${id}`);
  return draft;
});

/**
 * "Paste the form's questions" (with AI): a draft answer to each, from the
 * profile, the posting, the facts and the saved answers. Nothing is saved:
 * the user copies what they want into the form.
 */
export const answerFormQuestions = action(z.object({ id, questions: z.string().trim().min(1, "Paste the form's questions first.").max(MAX_FORM_CHARACTERS, "That's too long. Paste the questions only.") }), async ({ id, questions }) => {
  const application = await prisma.application.findUnique({
    where: { id },
    select: { id: true, frozen: true, profileId: true, postingText: true, extracted: true, title: true, company: true, role: true, location: true, mode: true, salary: true, language: true },
  });
  if (!application) throw new ActionError(GONE);
  if (!(await isAiConfigured())) throw new ActionError("That needs an AI provider. Copy your saved answers instead, or set one up in Settings → AI provider.");
  const [provider, options, profile, facts, answers] = await Promise.all([
    getAiProvider(),
    loadTaskOptions(),
    profileOfApplication(application.frozen, application.profileId),
    loadFactTexts(id),
    loadAnswerFacts(),
  ]);
  const { data } = await answerForm(
    provider,
    { questions, profile, extracted: extractedOf(application), facts: [...answers, ...facts], posting: application.postingText },
    { ...options, language: application.language || options.language },
  );
  if (data.length === 0) throw new ActionError("No questions were found in that. Paste the form's questions as they're written.");
  return { answers: data };
});
