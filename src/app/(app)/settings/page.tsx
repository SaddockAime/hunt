import type { Metadata } from "next";

import { listAgentSearches } from "@/lib/agent/searches";
import { agentPortals } from "@/lib/agent/run";
import { loadAiSettingsView } from "@/lib/ai/config";
import { verifySession } from "@/lib/auth/session";
import { runAsEveryone } from "@/lib/current-user";
import { twoStepView } from "@/lib/auth/two-step";
import { exportFileName } from "@/lib/data-export";
import { jobSearchView, loadJobSearchConfig } from "@/lib/job-search/config";
import { COUNTRIES } from "@/lib/job-search/countries";
import { loadSearch } from "@/lib/posting-searches";
import { canSendMail } from "@/lib/server-mail";
import { prisma } from "@/lib/prisma";
import { loadProfileName } from "@/lib/profile-data";
import { listProfiles, profileSearchDefaults } from "@/lib/profiles";
import { listBlockedCompanies } from "@/lib/safety/blocked";
import { agentCoversOf } from "@/lib/settings";
import { loadInstallSettings, loadSettings } from "@/lib/settings-data";
import { lastKnownTimeZone } from "@/lib/time-zone";

import { AgentSection } from "./agent-section";
import { AiBehaviour } from "./ai-behaviour";
import { AiDataFlows } from "./ai-data-flows";
import { AiProviderSection } from "./ai-provider-section";
import { DataSection } from "./data-section";
import { DocumentsSection } from "./documents-section";
import { EmailsSection } from "./emails-section";
import { JobSearchSection } from "./job-search-section";
import { PeopleSection, type PeopleView } from "./people-section";
import { settingsSectionFromParam } from "./sections";
import { SettingsScreen } from "./settings-screen";
import { SignInSection } from "./sign-in-section";

export const metadata: Metadata = { title: "Settings" };

/** Settings; the section is in `?section=`. */
export default async function SettingsPage({ searchParams }: PageProps<"/settings">) {
  const { userId, admin } = await verifySession();
  const asked = settingsSectionFromParam((await searchParams).section);
  const section = asked === "people" && !admin ? "ai" : asked;
  const [settings, aiView] = await Promise.all([loadSettings(), section === "ai" ? loadAiSettingsView() : null]);

  return (
    <SettingsScreen section={section} admin={admin} aside={aiView ? <AiDataFlows provider={aiView.provider} /> : undefined}>
      {aiView ? (
        <>
          <AiProviderSection initial={aiView} />
          <AiBehaviour initial={{ creativity: settings.creativity, strict: settings.strict, showDiff: settings.showDiff, dailyNoteAi: settings.dailyNoteAi }} />
        </>
      ) : section === "jobs" ? (
        <JobSearchSection
          initial={jobSearchView(await loadJobSearchConfig())}
          admin={admin}
          archiveDays={settings.archiveAfterDays}
          blocked={(await listBlockedCompanies()).map(({ id, name }) => ({ id, name }))}
        />
      ) : section === "agent" ? (
        <AgentSection
          initial={{
            enabled: settings.agentEnabled,
            hour: settings.agentHour,
            covers: agentCoversOf(settings),
            maxScores: settings.agentMaxScores,
            maxDrafts: settings.agentMaxDrafts,
            autoDraft: settings.agentAutoDraft,
          }}
          searches={await listAgentSearches()}
          suggestedQuery={(await loadSearch())?.query}
          profiles={await Promise.all((await listProfiles()).map(async (profile) => ({ ...profile, defaults: await profileSearchDefaults(profile.id) })))}
          sources={agentPortals(await loadJobSearchConfig())}
          countries={COUNTRIES}
          timeZone={await lastKnownTimeZone()}
          admin={admin}
        />
      ) : section === "people" ? (
        <PeopleSection view={await peopleView(userId)} />
      ) : section === "emails" ? (
        <EmailsSection email={(await verifySession()).email} on={settings.emailNotices} sends={canSendMail()} />
      ) : section === "signin" ? (
        <SignInSection {...await signInView()} />
      ) : section === "data" ? (
        <DataSection
          hasApiKey={settings.apiKeyEnc !== null || Object.keys(settings.portalKeysEnc).length > 0}
          exportName={exportFileName()}
          jobRetentionHours={settings.jobRetentionHours}
        />
      ) : (
        <DocumentsSection
          // Only these fields: the settings also hold the encrypted API key, which never leaves the server.
          initial={{
            paper: settings.paper,
            dateFormat: settings.dateFormat,
            defaultTone: settings.defaultTone,
            docLanguage: settings.docLanguage,
            customLanguages: settings.customLanguages,
            fileNamePattern: settings.fileNamePattern,
            includeRefs: settings.includeRefs,
            documentsToWrite: settings.documentsToWrite,
            letterTemplate: settings.letterTemplate,
            followUpTemplate: settings.followUpTemplate,
            writingVoice: settings.writingVoice,
          }}
          preview={await filePreview()}
        />
      )}
    </SettingsScreen>
  );
}

async function signInView() {
  const { userId, email } = await verifySession();
  const view = twoStepView((await prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { twoStep: true } })).twoStep);
  return { email, view: view.on ? ({ on: true, since: view.since, recoveryLeft: view.recoveryLeft } as const) : ({ on: false } as const) };
}

async function peopleView(you: string): Promise<PeopleView> {
  const day = (date: Date) => date.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
  const [{ signUpOpen }, invites, users, applications] = await Promise.all([
    loadInstallSettings(),
    prisma.invite.findMany({ where: { usesLeft: { gt: 0 }, OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }] }, orderBy: { createdAt: "desc" } }),
    prisma.user.findMany({ orderBy: { createdAt: "asc" } }),
    // Only how many each has, never what's in them.
    runAsEveryone(() => prisma.application.groupBy({ by: ["userId"], _count: { _all: true } })),
  ]);
  const counts = new Map(applications.map((group) => [group.userId, group._count._all]));
  return {
    signUpOpen,
    invites: invites.map(({ code, note, usesLeft, expiresAt }) => ({ code, note, usesLeft, expires: expiresAt ? day(expiresAt) : null })),
    accounts: users.map((user) => ({
      id: user.id,
      email: user.email,
      admin: user.admin,
      off: user.disabledAt !== null,
      you: user.id === you,
      applications: counts.get(user.id) ?? 0,
      seen: user.seenAt ? day(user.seenAt) : null,
    })),
  };
}

/** The file name preview uses your name and your latest application, or sample values. */
async function filePreview() {
  const [name, latest] = await Promise.all([
    loadProfileName(),
    prisma.application.findFirst({ where: { awaitingReview: false }, orderBy: { createdAt: "desc" }, select: { company: true, role: true } }),
  ]);
  return {
    name: name.trim() || "Jane Doe",
    company: latest?.company.trim() || "Ledgerly",
    role: latest?.role.trim() || "Senior Product Designer",
  };
}
