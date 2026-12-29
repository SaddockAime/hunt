"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import { countedAttempt } from "@/lib/auth/guard";
import { verifyPassword } from "@/lib/auth/password-hash";
import { removeAccount } from "@/lib/auth/remove-account";
import { endSession } from "@/lib/auth/session";
import { currentUserId } from "@/lib/current-user";
import { AiProvider, Creativity, DateFormat, JobStatus, PaperSize, Tone } from "@/generated/prisma/enums";
import { MAX_FOLLOW_UP_TEMPLATE } from "@/lib/follow-up-template";
import { MAX_WRITING_VOICE } from "@/lib/writing/voice";
import { action, adminAction, ActionError } from "@/lib/action";
import { lockAgentSearches } from "@/lib/agent/searches";
import { AiError, createProvider } from "@/lib/ai";
import type { AiErrorKind } from "@/lib/ai/errors";
import { applyApiKeyChange } from "@/lib/ai/api-key";
import { keyEnding, keyStateOf, loadAiConfig, loadAiSettingsView, sameServer } from "@/lib/ai/config";
import { AI_TIMEOUT_LIMITS, type KeyState } from "@/lib/ai/provider-options";
import { DOCUMENT_LANGUAGES } from "@/lib/document-language";
import { JobSearchError, testSource } from "@/lib/job-search";
import { credentialsFor, jobSearchView, loadJobSearchConfig, portalSetup, requestContext, savePortals } from "@/lib/job-search/config";
import { sourceIdSchema, type JobSource } from "@/lib/job-search/search";
import { sourceInfo } from "@/lib/job-search/sources";
import { listEntries } from "@/lib/portals/list-field";
import { cancelJob, startJob } from "@/lib/jobs/runner";
import { countTailoredDocuments, deleteAllDownloads, zipPdfsJob } from "@/lib/jobs/zip-pdfs";
import { prisma } from "@/lib/prisma";
import { applySecretChange, JOB_SOURCE_KEY } from "@/lib/secrets";
import { aiChoice, AI_CHOICES, pickModel, type AiChoiceId } from "@/lib/setup/ai-choices";

import { DOCUMENTS_TO_WRITE, isArchiveDays, isJobRetention } from "@/lib/settings";
import { firstProfileId } from "@/lib/profiles";
import { loadSettings, saveSettings } from "@/lib/settings-data";

// Settings → AI key (E6-3). Every field saves on its own, so a test
// or a model list always reflects what's saved.

/** The key state after a change, for the settings screen. */
async function currentKeyState(): Promise<KeyState> {
  return keyStateOf(await currentUserId(), await loadSettings());
}

/** The saved key's last four characters (ST4), for the masked field. */
async function currentKeyEnding(): Promise<string | null> {
  return keyEnding(await currentUserId(), await loadSettings());
}

/**
 * Saves the provider, server address and model (SET-1). A key belongs to
 * its provider and server: another provider, or an address on another host
 * (public PR 107), removes it, so it's never sent to a server it wasn't
 * made for. Another path or model keeps it. A change that would remove the
 * key saves nothing and answers `confirmKeyRemoval` until it's sent again
 * with `removeKey`, so a half-typed address or a stray click can't lose it.
 * `keyRemoved` says the key went, which the screen explains.
 */
export const saveAiProvider = action(
  z.object({
    provider: z.enum(AiProvider),
    // Saved as typed: the connection test explains a wrong address.
    baseUrl: z.string().trim().max(500),
    model: z.string().trim().max(200),
    /** The user agreed to remove the saved key, if the change needs it. */
    removeKey: z.boolean().optional(),
  }),
  async ({ provider, baseUrl, model, removeKey }) => {
    const current = await loadSettings();
    const keepsKey = current.provider === provider && sameServer(provider, current.baseUrl, baseUrl);
    const removesKey = !keepsKey && current.apiKeyEnc !== null;
    if (removesKey && !removeKey) {
      return { confirmKeyRemoval: true as const, keyState: await currentKeyState(), keyEnding: await currentKeyEnding() };
    }
    await saveSettings({
      provider,
      baseUrl: baseUrl || null,
      model: model || null,
      ...(keepsKey ? {} : { apiKeyEnc: null }),
    });
    // The overview, Get started and the AI buttons all read this on the server.
    revalidatePath("/", "layout");
    return { keyState: await currentKeyState(), keyEnding: await currentKeyEnding(), ...(removesKey ? { keyRemoved: true as const } : {}) };
  },
);

const choiceIds = AI_CHOICES.map((choice) => choice.id) as [AiChoiceId, ...AiChoiceId[]];
const CHECK_TIMEOUT_MS = 60_000;

/**
 * A pasted key's check: saves the company it's for with the key, picks the
 * first of its models the account has, and sends it a short question. Saved
 * either way, so a key waiting for credit doesn't have to be pasted again.
 */
export const connectAi = action(z.object({ choice: z.enum(choiceIds), key: z.string().trim().min(1).max(1000) }), async ({ choice: id, key }) => {
  const choice = aiChoice(id);
  const saved = await loadSettings();
  const apiKeyEnc = applyApiKeyChange(await currentUserId(), null, { action: "set", value: key });
  await saveSettings({ provider: choice.provider, baseUrl: choice.baseUrl, model: choice.models[0], apiKeyEnc });

  const config = { ...(await loadAiConfig()), timeoutMs: CHECK_TIMEOUT_MS };
  try {
    let served: string[] = [];
    try {
      served = await createProvider(config).listModels(AbortSignal.timeout(15_000));
    } catch (error) {
      // A server without a model list still answers; a wrong key or no connection is the answer already.
      if (!(error instanceof AiError) || error.kind === "auth" || error.kind === "unreachable" || error.kind === "config") throw error;
    }
    const model = pickModel(choice.models, served, choice.anyModel);
    if (!model) {
      return { connected: false as const, message: `Your ${choice.name} account doesn't offer the models hunt uses: ${choice.models.join(" or ")}.` };
    }
    await saveSettings({ model });
    await createProvider({ ...config, model }).test(AbortSignal.timeout(CHECK_TIMEOUT_MS));
    revalidatePath("/", "layout");
    return { connected: true as const };
  } catch (error) {
    if (!(error instanceof AiError)) throw error;
    // A key the company refused is no use to keep.
    if (error.kind === "auth") await saveSettings({ provider: saved.provider, baseUrl: saved.baseUrl, model: saved.model, apiKeyEnc: saved.apiKeyEnc });
    return { connected: false as const, message: error.message };
  }
});

/** A connection test on a stop-watch has no business waiting minutes. */
const TEST_TIMEOUT_MS = 60_000;
/** Right after a key is saved, the answer is wanted while the person is still looking. */
const KEY_CHECK_TIMEOUT_MS = 30_000;

/** What a connection test found, for the screen. `kind` is the AiError kind when it failed. */
export type ConnectionCheck =
  | { ok: true; model: string; seconds: number; at: string }
  | { ok: false; kind: AiErrorKind; message: string; at: string };

/**
 * One short prompt to the saved provider, timed, and the result kept
 * (E34-1) with what it tested, for the section and the overview; a change to
 * the provider, address or model makes it old.
 */
async function checkConnection(timeoutMs: number): Promise<ConnectionCheck> {
  // What it tests, read without the key, so a key that can't be read is a result too.
  const { provider: chosen, baseUrl, model: chosenModel } = await loadAiSettingsView();
  const tested = { at: new Date().toISOString(), provider: chosen, baseUrl, model: chosenModel };
  try {
    const config = await loadAiConfig();
    const provider = createProvider({ ...config, timeoutMs: Math.min(config.timeoutMs, timeoutMs) });
    const { model, latencyMs } = await provider.test();
    const seconds = Math.round(latencyMs / 100) / 10;
    await saveSettings({ aiTest: { ...tested, ok: true, seconds, error: null, kind: null } });
    return { ok: true, model, seconds, at: tested.at };
  } catch (error) {
    if (!(error instanceof AiError)) throw error;
    await saveSettings({ aiTest: { ...tested, ok: false, seconds: null, error: error.message, kind: error.kind } });
    return { ok: false, kind: error.kind, message: error.message, at: tested.at };
  } finally {
    revalidatePath("/", "layout");
  }
}

/**
 * Saves a new API key, encrypted (E6-2), or removes it, and for a new one
 * sends the provider one short request to see that it works: a key that's
 * wrong, out of credit or for another account shows up now, not at the first
 * cover letter. A key the provider refused is kept, so a typo can be fixed,
 * but counts as not ready (aiReadiness). The key never comes back to the browser.
 */
export const saveApiKey = action(
  z.object({
    provider: z.enum(AiProvider),
    change: z.discriminatedUnion("action", [
      z.object({ action: z.literal("set"), value: z.string().trim().min(1).max(1000) }),
      z.object({ action: z.literal("clear") }),
    ]),
  }),
  async ({ provider, change }) => {
    const current = await loadSettings();
    await saveSettings({
      apiKeyEnc: applyApiKeyChange(await currentUserId(), current.apiKeyEnc, change),
      // A key pasted before any provider was chosen makes it the saved choice.
      ...(current.provider ? {} : { provider }),
      // The last test was of the old key.
      aiTest: null,
    });
    let check: ConnectionCheck | null = null;
    // Without a model there's nothing to ask yet; the model's own prompt says so.
    if (change.action === "set" && (await loadAiConfig()).model) check = await checkConnection(KEY_CHECK_TIMEOUT_MS);
    revalidatePath("/", "layout");
    return { keyState: await currentKeyState(), keyEnding: await currentKeyEnding(), check };
  },
);

/**
 * How long one AI request may take, in seconds (public issue 118); null goes
 * back to hunt's own. A task started
 * after the change has it.
 */
export const saveAiTimeout = action(
  z.object({ seconds: z.number().int().min(AI_TIMEOUT_LIMITS.min).max(AI_TIMEOUT_LIMITS.max).nullable() }),
  async ({ seconds }) => {
    await saveSettings({ aiTimeoutSeconds: seconds });
    revalidatePath("/", "layout");
    return { seconds };
  },
);

/** The models the saved server offers, for the model select. */
export const listAiModels = action(z.object({}), async () => {
  try {
    const provider = createProvider(await loadAiConfig());
    return { models: await provider.listModels(AbortSignal.timeout(15_000)), problem: null };
  } catch (error) {
    if (error instanceof AiError) return { models: [], problem: error.message };
    throw error;
  }
});

/** "Test connection" (SET-2): see checkConnection. */
export const testAiConnection = action(z.object({}), async () => {
  const check = await checkConnection(TEST_TIMEOUT_MS);
  return check.ok
    ? { connected: true as const, model: check.model, seconds: check.seconds, at: check.at }
    : { connected: false as const, message: check.message, kind: check.kind, at: check.at };
});

// Settings → Job sources (E14-4, E22-3). Every field saves on its own; each
// returns what the section shows, never a key.

const loadView = async () => jobSearchView(await loadJobSearchConfig());

const portalId = sourceIdSchema;

/** The portal's config, or an error for one hunt doesn't have. */
async function knownPortal(id: JobSource) {
  const setup = portalSetup(await loadJobSearchConfig(), id);
  if (!setup) throw new ActionError(`${sourceInfo(id).name} isn't a portal hunt searches.`);
  return setup;
}

/** Switches a portal on or off; any number can be on. */
export const setPortalOn = adminAction(z.object({ portal: portalId, on: z.boolean() }), async ({ portal, on }) => {
  await knownPortal(portal);
  await savePortals(({ portals, keys }) => {
    const current = portals[portal] ?? { on: false, fields: {} };
    return { portals: { ...portals, [portal]: { ...current, on } }, keys };
  });
  return loadView();
});

/** Saves one of a portal's text, choice or list fields (the Adzuna app ID, the JSearch host, companies' boards), which aren't secrets. */
export const savePortalField = adminAction(
  z.object({ portal: portalId, field: z.string().min(1).max(40), value: z.string().trim().max(5000) }),
  async ({ portal, field, value: typed }) => {
    const setup = await knownPortal(portal);
    const definition = setup.config.fields.find((entry) => entry.name === field);
    if (!definition || (definition.type !== "text" && definition.type !== "choice" && definition.type !== "list")) throw new ActionError("That field can't be saved here.");
    if (definition.type === "text" && typed.length > 500) throw new ActionError("That's longer than this field takes.");
    if (definition.type === "choice" && !definition.options.some((option) => option.value === typed)) throw new ActionError("Choose one of the options.");
    let value = typed;
    if (definition.type === "list") {
      // Kept one a line, as the search reads them; a line that's neither a name nor a link is said, not dropped.
      const { entries, unread } = listEntries(typed, Number.MAX_SAFE_INTEGER);
      if (unread.length > 0) throw new ActionError(`${unread.length === 1 ? `“${unread[0]}” isn't` : `${unread.length} lines aren't`} a name or a link hunt can read.`);
      if (entries.length > definition.max) throw new ActionError(`${definition.label} takes up to ${definition.max}.`);
      value = entries.join("\n");
    }
    await savePortals(({ portals, keys }) => {
      const current = portals[portal] ?? { on: false, fields: {} };
      const fields = { ...current.fields };
      // An emptied list stays empty when the portal starts with a list of its own (hunt); otherwise empty means "not set".
      if (value || (definition.type === "list" && definition.default?.length)) fields[field] = value;
      else delete fields[field];
      return { portals: { ...portals, [portal]: { ...current, fields } }, keys };
    });
    return loadView();
  },
);

/** Saves a portal's key, encrypted for job sources only, or removes it. The key never comes back to the browser. */
export const savePortalKey = adminAction(
  z.object({
    portal: portalId,
    field: z.string().min(1).max(40),
    change: z.discriminatedUnion("action", [
      z.object({ action: z.literal("set"), value: z.string().trim().min(1).max(1000) }),
      z.object({ action: z.literal("clear") }),
    ]),
  }),
  async ({ portal, field, change }) => {
    const setup = await knownPortal(portal);
    if (setup.config.fields.find((entry) => entry.name === field)?.type !== "secret") throw new ActionError("That isn't a key.");
    await savePortals(({ portals, keys }) => {
      const own = { ...keys[portal] };
      const stored = applySecretChange(JOB_SOURCE_KEY, own[field] ?? null, change);
      if (stored) own[field] = stored;
      else delete own[field];
      return { portals: { ...portals, [portal]: portals[portal] ?? { on: false, fields: {} } }, keys: { ...keys, [portal]: own } };
    });
    return loadView();
  },
);

/** "Test connection": the smallest request a portal takes, timed. */
export const testPortal = adminAction(z.object({ portal: portalId }), async ({ portal }) => {
  const config = await loadJobSearchConfig();
  const started = performance.now();
  try {
    await testSource(portal, credentialsFor(config, portal), requestContext(portal));
    return { connected: true as const, seconds: Math.round((performance.now() - started) / 100) / 10 };
  } catch (error) {
    if (error instanceof JobSearchError) return { connected: false as const, message: error.message };
    throw error;
  }
});

/**
 * Saves the settings that are a plain choice or switch, each as it changes
 * (E10-2, E10-3). Only the fields given are touched.
 */
export const updateSettings = action(
  z.strictObject({
    creativity: z.enum(Creativity).optional(),
    strict: z.boolean().optional(),
    showDiff: z.boolean().optional(),
    /** The dashboard's daily note by the AI (E28-6). */
    dailyNoteAi: z.boolean().optional(),
    emailNotices: z.boolean().optional(),
    paper: z.enum(PaperSize).optional(),
    dateFormat: z.enum(DateFormat).optional(),
    defaultTone: z.enum(Tone).optional(),
    /** A language name, or null for the posting's language. */
    docLanguage: z.string().trim().min(1).max(60).nullable().optional(),
    fileNamePattern: z.string().max(200).optional(),
    includeRefs: z.boolean().optional(),
    documentsToWrite: z.enum(DOCUMENTS_TO_WRITE).optional(),
    /** hunt: the cover letter template used without AI; null for the default. */
    letterTemplate: z.string().max(10_000).nullable().optional(),
    /** hunt: the follow-up message used without AI; null for the default. */
    followUpTemplate: z.string().max(MAX_FOLLOW_UP_TEMPLATE).nullable().optional(),
    /** hunt: a sample of the user's own writing; null without one. */
    writingVoice: z.string().max(MAX_WRITING_VOICE).nullable().optional(),
    jobRetentionHours: z.number().refine(isJobRetention).optional(),
    archiveAfterDays: z.number().refine(isArchiveDays).optional(),
  }),
  async (changes) => {
    await saveSettings(changes);
    return null;
  },
);

/**
 * "Other language…" (SET-7): adds a language to the list and writes
 * documents in it. A name already in the list, in any case, is just picked.
 */
export const addDocumentLanguage = action(
  z.object({ name: z.string().trim().min(1, "Type a language first.").max(60) }),
  async ({ name }) => {
    const { customLanguages } = await loadSettings();
    const known = [...DOCUMENT_LANGUAGES.map((language) => language.name), ...customLanguages];
    const existing = known.find((language) => language.toLocaleLowerCase() === name.toLocaleLowerCase());
    await saveSettings({ docLanguage: existing ?? name, ...(existing ? {} : { customLanguages: [...customLanguages, name] }) });
    return { language: existing ?? name, added: !existing };
  },
);

/** "Download all PDFs" (E10-5): zips every tailored document in the background. */
export const startZippingPdfs = action(z.object({}), async () => {
  const documents = await countTailoredDocuments();
  if (documents === 0) throw new ActionError("There are no tailored documents to download yet.");
  return { jobId: await startJob(zipPdfsJob, {}), documents };
});

/**
 * "Delete for good" (E10-8, SET-11): removes the profile, every application
 * with its documents, custom themes, settings, background jobs and the
 * download files, then puts back what a new install has. The session stays;
 * the user lands on the empty dashboard.
 */
export const deleteEverything = action(z.object({ confirm: z.literal("DELETE") }), async () => {
  const unfinished = await prisma.job.findMany({ where: { status: { in: [JobStatus.QUEUED, JobStatus.RUNNING] } }, select: { id: true } });
  for (const job of unfinished) await cancelJob(job.id);

  await prisma.$transaction(async (tx) => {
    await lockAgentSearches(tx);
    await tx.job.deleteMany();
    // Find jobs' postings and past searches (E14-9, E14-10).
    await tx.posting.deleteMany();
    await tx.postingSearch.deleteMany();
    // What the job agent found (E16).
    await tx.agentCandidate.deleteMany();
    await tx.agentSearch.deleteMany();
    await tx.postingScore.deleteMany();
    await tx.blockedCompany.deleteMany();
    await tx.employerCheck.deleteMany();
    // Applications take their history, documents, chat and notes along.
    await tx.application.deleteMany();
    await tx.experience.deleteMany();
    await tx.project.deleteMany();
    await tx.skill.deleteMany();
    await tx.language.deleteMany();
    await tx.education.deleteMany();
    await tx.certification.deleteMany();
    await tx.publication.deleteMany();
    await tx.reference.deleteMany();
    await tx.customSection.deleteMany();
    // Every profile, with whatever is left of its own (E24-1).
    await tx.profile.deleteMany();
    await tx.fact.deleteMany();
    await tx.answer.deleteMany();
    await tx.profileField.deleteMany();
    await tx.theme.deleteMany({ where: { builtIn: false } });
    await tx.setting.deleteMany();
  });
  // Default settings need no rows; one empty profile does.
  await firstProfileId();
  await deleteAllDownloads();

  revalidatePath("/", "layout");
  redirect("/");
});

/** Deletes the account and everything in it, once the password is given again, and signs out. */
export const deleteMyAccount = action(z.object({ password: z.string().max(1000) }), async ({ password }, { session }) => {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: session.userId } });
  const attempt = await countedAttempt(user.email, user);
  if (!(await verifyPassword(password, user.passwordHash))) throw new ActionError("That's not your password.");
  const [accounts, admins] = await Promise.all([prisma.user.count(), prisma.user.count({ where: { admin: true, disabledAt: null } })]);
  if (user.admin && admins === 1 && accounts > 1) throw new ActionError("You're the only admin. Make someone else an admin first, in Settings → People.");
  await attempt.succeeded();
  await removeAccount(user.id);
  await endSession();
  redirect("/login");
});
