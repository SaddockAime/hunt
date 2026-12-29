import "server-only";

import { withNewIds } from "@/lib/import-ids";
import { currentUserId } from "@/lib/current-user";
import { Prisma, type PrismaClient } from "@/generated/prisma/client";
import { encryptApiKey } from "@/lib/ai/api-key";
import { agentSearchInputSchema, countInWords, legacyAgentQuery, MAX_AGENT_SEARCHES } from "@/lib/agent/search";
import { lockAgentSearches } from "@/lib/agent/searches";
import { ActionError } from "@/lib/action";
import { EXPORT_FORMAT, EXPORT_SCHEMA_VERSION, EXPORT_SCHEMA_VERSIONS, exportSchema, INSTALL_SETTINGS, SECRET_SETTINGS, type DossierExport } from "@/lib/data-export";
import { moveAgentFinds } from "@/lib/agent/move-in";
import { fillMatchKeys, movePastSearches } from "@/lib/library";
import { isOwnBasic } from "@/lib/profile";
import { PROFILE_SETTING_KEYS } from "@/lib/profile-settings";
import { DEFAULT_PROFILE_NAME } from "@/lib/profiles";
import { settingKeys } from "@/lib/settings";

// Restoring from an export file (E10-6, SET-10): everything is replaced in
// one transaction, so a failure changes nothing. The caller backs up the
// current data first.

export type ImportSummary = { applications: number; roles: number; skills: number; themes: number; notes: number };

/** Reads an export file, or says in plain words why it can't be used. */
export function parseExport(text: string): { ok: true; data: DossierExport } | { ok: false; error: string } {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return { ok: false, error: "That file isn't a hunt export: it isn't JSON." };
  }
  const header = json as { format?: unknown; schemaVersion?: unknown };
  if (typeof json !== "object" || json === null || header.format !== EXPORT_FORMAT) {
    return { ok: false, error: "That file isn't a hunt export." };
  }
  if (typeof header.schemaVersion !== "number") return { ok: false, error: "That export has no schema version, so it can't be read." };
  if (header.schemaVersion > EXPORT_SCHEMA_VERSION) {
    return { ok: false, error: `That export comes from a newer version of hunt (schema ${header.schemaVersion}). Update this server first.` };
  }
  if (!EXPORT_SCHEMA_VERSIONS.includes(header.schemaVersion)) {
    return { ok: false, error: `That export's schema version (${header.schemaVersion}) isn't one this version of hunt can read.` };
  }
  const parsed = exportSchema.safeParse(json);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return { ok: false, error: `That export is damaged or incomplete (${issue.path.join(".") || "the file"}: ${issue.message}).` };
  }
  return { ok: true, data: parsed.data };
}

/** What a file holds, for "replace this with that". */
export function summarizeExport(data: DossierExport): ImportSummary {
  return {
    applications: data.applications.length,
    roles: data.profile.experience.length,
    skills: data.profile.skills.length,
    themes: data.themes.length,
    notes: data.applications.reduce((count, application) => count + application.notes.length, 0),
  };
}

/** What the database holds now, the same way. */
export async function currentSummary(db: PrismaClient): Promise<ImportSummary> {
  const [applications, roles, skills, themes, notes] = await Promise.all([
    db.application.count(),
    db.experience.count(),
    db.skill.count(),
    db.theme.count({ where: { builtIn: false } }),
    db.note.count(),
  ]);
  return { applications, roles, skills, themes, notes };
}

/** A copy of `value` without `keys`. */
function omit<T extends object, K extends keyof T>(value: T, ...keys: K[]): Omit<T, K> {
  return Object.fromEntries(Object.entries(value).filter(([key]) => !keys.includes(key as K))) as Omit<T, K>;
}

const json = (value: unknown) => (value === null || value === undefined ? Prisma.DbNull : (value as Prisma.InputJsonValue));
/**
 * Replaces the current user's data with the export's, in one transaction. The
 * saved AI key stays as it is unless the file carries one, which is then
 * encrypted with this server's secret.
 */
export async function importExport(db: PrismaClient, file: DossierExport): Promise<void> {
  const { settings: fileSettings, apiKey } = file;
  // Job source keys an older file carries are left out: they're set for the whole copy.
  const fromFile: Record<string, string | null> = { apiKeyEnc: apiKey ? encryptApiKey(await currentUserId(), apiKey) : null };
  const keptKeys = [...SECRET_SETTINGS.filter((key) => !fromFile[key]), ...INSTALL_SETTINGS];
  // Also validate direct callers, before deleting anything. Files before
  // version 11 (public PR 61) had one agentQuery; from 11 it's never brought back.
  let agentSearches = file.agentSearches ?? [];
  if (file.schemaVersion <= 10 && agentSearches.length === 0) {
    const query = legacyAgentQuery(fileSettings.find((setting) => setting.key === "agentQuery")?.value ?? "null");
    if (query) agentSearches = [{ id: "agent-search-legacy", name: "My search", query, enabled: true, sort: 0, profileId: null, allProfiles: false, createdAt: file.exportedAt, updatedAt: file.exportedAt }];
  }
  if (agentSearches.length > MAX_AGENT_SEARCHES) throw new ActionError(`Keep at most ${countInWords(MAX_AGENT_SEARCHES)} Agent searches.`);
  agentSearches = agentSearches.map((search) => {
    const parsed = agentSearchInputSchema.safeParse(search);
    if (!parsed.success) throw new ActionError(`That export has an invalid Agent search: ${parsed.error.issues[0].message}`);
    return { ...search, ...parsed.data };
  });
  // A file before version 13 has one profile, made from its headline, summary and Base resume settings (E24-1).
  const data = withNewIds({ ...file, profiles: file.profiles?.length ? file.profiles : [legacyProfile(file)], agentSearches });
  const { profile, themes, settings, applications, postings, searches, agentCandidates } = data;
  agentSearches = data.agentSearches!;
  await db.$transaction(
    async (tx) => {
      await lockAgentSearches(tx);
      // Out with the old. Applications take their history, documents, chat,
      // notes and jobs along; the other jobs (a resume import, postings read
      // for applications never created) hold the old data too.
      await tx.job.deleteMany();
      await tx.posting.deleteMany();
      await tx.postingSearch.deleteMany();
      await tx.agentCandidate.deleteMany();
      await tx.agentSearch.deleteMany();
      // hunt: the companies never shown come from the file; what was found about employers is looked up again.
      await tx.blockedCompany.deleteMany();
      await tx.employerCheck.deleteMany();
      // Scores of postings (#208) belong to the profile being replaced; they're left out of exports, since they can be made again.
      await tx.postingScore.deleteMany();
      await tx.application.deleteMany();
      // Every profile, and with it its own rows (E24-1).
      await tx.profile.deleteMany();
      await tx.experience.deleteMany();
      await tx.project.deleteMany();
      await tx.skill.deleteMany();
      await Promise.all([
        tx.profileField.deleteMany(),
        tx.language.deleteMany(),
        tx.education.deleteMany(),
        tx.certification.deleteMany(),
        tx.customSection.deleteMany(),
        tx.publication.deleteMany(),
        tx.reference.deleteMany(),
        tx.fact.deleteMany(),
        tx.answer.deleteMany(),
        tx.theme.deleteMany({ where: { builtIn: false } }),
        tx.setting.deleteMany({ where: { key: { notIn: keptKeys } } }),
      ]);

      // In with the new. The profiles first: rows from before version 13 say
      // nothing of profiles, so they go to the first.
      const profiles = data.profiles!;
      await tx.profile.createMany({ data: profiles as Prisma.ProfileCreateManyInput[] });
      const known = new Set(profiles.map((entry) => entry.id));
      const first = [...profiles].sort((a, b) => a.sort - b.sort || a.createdAt.getTime() - b.createdAt.getTime())[0].id;
      const own = <T extends { profileId?: string }>(row: T) => ({ ...row, profileId: row.profileId && known.has(row.profileId) ? row.profileId : first });

      await tx.profileField.createMany({ data: profile.fields.filter((field) => !isOwnBasic(field.key)) });
      await tx.skill.createMany({ data: profile.skills.map(own) });
      await tx.language.createMany({ data: profile.languages });
      await tx.experience.createMany({ data: profile.experience.map((entry) => own(omit(entry, "skillIds"))) });
      await tx.experienceSkill.createMany({
        data: profile.experience.flatMap((entry) => [...new Set(entry.skillIds)].map((skillId) => ({ experienceId: entry.id, skillId }))),
      });
      await tx.project.createMany({ data: profile.projects.map((entry) => own(omit(entry, "skillIds"))) });
      await tx.projectSkill.createMany({
        data: profile.projects.flatMap((entry) => [...new Set(entry.skillIds)].map((skillId) => ({ projectId: entry.id, skillId }))),
      });
      await tx.education.createMany({ data: profile.education.map(own) });
      await tx.certification.createMany({ data: profile.certifications.map(own) });
      await tx.customSection.createMany({ data: profile.customSections.map((section) => own(omit(section, "items"))) });
      await tx.customItem.createMany({ data: profile.customSections.flatMap((section) => section.items.map((item) => ({ ...item, sectionId: section.id }))) });
      await tx.publication.createMany({ data: profile.publications.map(own) });
      await tx.reference.createMany({ data: profile.references.map(own) });
      await tx.fact.createMany({ data: profile.facts });
      await tx.answer.createMany({ data: profile.answers });
      await tx.theme.createMany({ data: themes.map((theme) => ({ ...theme, builtIn: false })) });
      await tx.setting.createMany({
        data: settings.filter(
          (setting) => settingKeys.includes(setting.key) && !SECRET_SETTINGS.includes(setting.key) && !INSTALL_SETTINGS.includes(setting.key) && !isProfileSetting(setting.key),
        ),
      });
      for (const [key, value] of Object.entries(fromFile)) if (value) await tx.setting.create({ data: { key, value } });

      const themeIds = new Set((await tx.theme.findMany({ select: { id: true } })).map((theme) => theme.id));
      await tx.application.createMany({
        data: applications.map((application) => ({
          ...omit(application, "events", "record", "documents", "messages", "notes", "facts", "knownGaps", "interviews", "offer", "userNote"),
          // Its profile is one of the file's, or the first (E24-6).
          profileId: application.profileId && known.has(application.profileId) ? application.profileId : null,
          extracted: json(application.extracted),
          match: json(application.match),
          sections: json(application.sections),
          frozen: json(application.frozen),
          resumeFit: json(application.resumeFit),
          messageDraft: json(application.messageDraft),
        })),
      });
      await tx.statusEvent.createMany({
        data: applications.flatMap((application) => application.events.map((event) => ({ ...event, applicationId: application.id }))),
      });
      // hunt: what the user approved and sent themselves, as the file has it.
      await tx.applicationEvent.createMany({
        data: applications.flatMap((application) => application.record.map((event) => ({ id: event.id, kind: event.kind, at: event.at, applicationId: application.id, ...(event.detail == null ? {} : { detail: event.detail as Prisma.InputJsonValue }) }))),
      });
      await tx.document.createMany({
        data: applications.flatMap((application) =>
          application.documents.map((document) => ({
            ...omit(document, "versions"),
            applicationId: application.id,
            units: (document.units ?? []) as Prisma.InputJsonValue,
            trimmed: json(document.trimmed),
            // A theme that isn't here falls back to the base theme.
            themeId: document.themeId && themeIds.has(document.themeId) ? document.themeId : null,
          })),
        ),
      });
      await tx.documentVersion.createMany({
        data: applications.flatMap((application) =>
          application.documents.flatMap((document) =>
            (document.versions ?? []).map((version) => ({ ...version, documentId: document.id, units: version.units as Prisma.InputJsonValue })),
          ),
        ),
      });
      await tx.chatMessage.createMany({
        data: applications.flatMap((application) =>
          application.messages.map((message) => ({ ...message, applicationId: application.id, edits: json(message.edits) })),
        ),
      });
      await tx.note.createMany({
        data: applications.flatMap((application) => application.notes.map((note) => ({ ...note, applicationId: application.id }))),
      });
      // An older file's "Anything I should know?" becomes the application's first fact, as on upgrading (APP-15).
      await tx.fact.createMany({
        data: applications.flatMap((application) => [
          ...(application.facts.length === 0 && application.userNote?.trim()
            ? [{ text: application.userNote.trim(), createdAt: application.createdAt, updatedAt: application.createdAt }]
            : []),
          ...application.facts,
        ].map((fact) => ({ ...fact, applicationId: application.id }))),
      });
      await tx.offer.createMany({
        data: applications.flatMap((application) => (application.offer ? [{ ...application.offer, applicationId: application.id }] : [])),
      });
      await tx.interview.createMany({
        data: applications.flatMap((application) => application.interviews.map((round) => ({ ...round, applicationId: application.id, prep: json(round.prep) }))),
      });
      await tx.knownGap.createMany({
        data: applications.flatMap((application) => application.knownGaps.map((gap) => ({ ...gap, applicationId: application.id }))),
      });
      // A posting's application that isn't in the file leaves it unlinked.
      const applicationIds = new Set(applications.map((application) => application.id));
      await tx.posting.createMany({
        data: postings.map((posting) => ({
          ...posting,
          applicationId: posting.applicationId && applicationIds.has(posting.applicationId) ? posting.applicationId : null,
          // Before version 12, a file held kept postings only: seen, and last found when kept.
          lastFoundAt: posting.lastFoundAt ?? posting.createdAt,
          seenAt: posting.seenAt === undefined ? posting.updatedAt : posting.seenAt,
          mergedIntoId: null,
        })),
      });
      // The same job on another portal (E22-6), once every posting is there to point to.
      const postingIds = new Set(postings.map((posting) => posting.id));
      for (const posting of postings) {
        if (posting.mergedIntoId && posting.mergedIntoId !== posting.id && postingIds.has(posting.mergedIntoId)) {
          await tx.posting.update({ where: { id: posting.id }, data: { mergedIntoId: posting.mergedIntoId } });
        }
      }
      await fillMatchKeys(tx);
      // The agent's searches first: its runs are searches that point to them (E22-8).
      // A search's profile is one of the file's, or the first (E24-6).
      await tx.agentSearch.createMany({ data: agentSearches.map((search) => ({ ...search, profileId: search.profileId && known.has(search.profileId) ? search.profileId : null })) });
      const searchIds = new Set(agentSearches.map((search) => search.id));
      await tx.postingSearch.createMany({
        data: searches.map((search) => ({
          ...search,
          query: (search.query ?? {}) as Prisma.InputJsonValue,
          postings: (search.postings ?? []) as Prisma.InputJsonValue,
          portals: (search.portals ?? []) as Prisma.InputJsonValue,
          agentSearchId: search.agentSearchId && searchIds.has(search.agentSearchId) ? search.agentSearchId : null,
        })),
      });
      const searchIdsKept = new Set(searches.map((search) => search.id));
      await tx.postingFind.createMany({ data: data.postingFinds.filter((find) => postingIds.has(find.postingId) && searchIdsKept.has(find.searchId)) });
      // A file from before version 12 kept what each search found as JSON: into the library, once.
      await movePastSearches(tx);
      // The job agent's candidates (E16), so what it saw stays seen; a draft that isn't in the file leaves it unlinked.
      await tx.agentCandidate.createMany({
        data: agentCandidates.map((candidate) => ({
          ...candidate,
          reasons: json(candidate.reasons),
          redFlags: json(candidate.redFlags),
          applicationId: candidate.applicationId && applicationIds.has(candidate.applicationId) ? candidate.applicationId : null,
        })),
      });
      const candidateIds = new Set(agentCandidates.filter((candidate) => candidate.status !== "DISMISSED").map((candidate) => candidate.id));
      await tx.agentCandidateSearch.createMany({
        data: (data.agentCandidateSearches ?? []).filter((link) => candidateIds.has(link.candidateId)).map((link) => ({
          ...link, searchId: link.searchId && searchIds.has(link.searchId) ? link.searchId : null,
        })),
      });
      // A file from before E22-8 kept what the agent found apart from Jobs: into the library, once.
      await moveAgentFinds(tx);
      await tx.blockedCompany.createMany({ data: [...new Map(data.blockedCompanies.map((company) => [company.companyKey, company])).values()] });
    },
    // A big export takes longer than the default five seconds.
    { timeout: 120_000, maxWait: 10_000 },
  );
}

const isProfileSetting = (key: string) => (PROFILE_SETTING_KEYS as readonly string[]).includes(key);

/**
 * The one profile of a file before version 13 (E24-1), as the upgrade makes
 * it: named after the headline, with the headline, the summary and the Base
 * resume's settings, which were global then.
 */
function legacyProfile(data: DossierExport): NonNullable<DossierExport["profiles"]>[number] {
  const field = (key: string) => data.profile.fields.find((entry) => entry.key === key)?.value ?? "";
  const headline = field("headline");
  return {
    id: "first",
    name: headline.trim().slice(0, 80) || DEFAULT_PROFILE_NAME,
    sort: 0,
    headline,
    summary: field("summary"),
    settings: Object.fromEntries(data.settings.filter((setting) => isProfileSetting(setting.key)).map((setting) => [setting.key, setting.value])),
    createdAt: new Date(data.exportedAt),
    levelFrom: null,
    levelTo: null,
    updatedAt: new Date(data.exportedAt),
  };
}
