import type { Metadata } from "next";
import { headers } from "next/headers";

import { loadAiConfig, loadAiSettingsView } from "@/lib/ai/config";
import { loadAutopilotSettings } from "@/lib/autopilot/data";
import { agentPortal, jobSearchView, loadJobSearchConfig } from "@/lib/job-search/config";
import { portalUpdates } from "@/lib/portals/updates";
import { COUNTRIES } from "@/lib/job-search/countries";
import { isDesktopApp } from "@/lib/desktop";
import { loadSearch } from "@/lib/posting-searches";
import { agentPortals } from "@/lib/agent/run";
import { listAgentSearches } from "@/lib/agent/searches";
import { providerOption } from "@/lib/ai/provider-options";
import { lastNightlyBackup } from "@/lib/backup-schedule";
import { backupsDir } from "@/lib/backups";
import { mcpUrl } from "@/lib/connector/oauth";
import { exportFileName } from "@/lib/data-export";
import { isSqliteUrl } from "@/lib/database";
import { env } from "@/lib/env";
import { redirectUri } from "@/lib/google/oauth";
import { twoStepView } from "@/lib/auth/two-step-store";
import { googleClientView, googleView, mailboxView, microsoftClientView, requestOrigin, whenRan } from "@/lib/settings-views";
import { microsoftRedirectUri } from "@/lib/mail/microsoft";
import { lastKnownTimeZone, userTimeZone } from "@/lib/time-zone";
import { appVersion } from "@/lib/version";
import { prisma } from "@/lib/prisma";
import { loadProfileName } from "@/lib/profile-data";
import { listBlockedCompanies } from "@/lib/safety/blocked";
import { scoringProblem } from "@/lib/scoring";
import { loadScoringConfig, scoringView } from "@/lib/scoring/config";
import { agentCoversOf } from "@/lib/settings";
import { loadSettings } from "@/lib/settings-data";
import { loadSettingsStatus } from "@/lib/settings-status-data";
import { availableUpdate } from "@/lib/update-check";
import { USAGE_PING_HOST, usagePingAvailable, usagePingChoice } from "@/lib/usage-ping";

import { AgentSection } from "./agent-section";
import { AutopilotSection } from "./autopilot-section";
import { PortalCatalog } from "./browse-portals";
import { AiBehaviour } from "./ai-behaviour";
import { AiDataFlows } from "./ai-data-flows";
import { AiProviderSection } from "./ai-provider-section";
import { DataSection } from "./data-section";
import { DocumentsSection } from "./documents-section";
import { GoogleSection } from "./google-section";
import { GoogleNotice } from "./google-notice";
import { JobSearchSection } from "./job-search-section";
import { MailboxSection } from "./mailbox-section";
import { ScoringSection } from "./scoring-section";
import { AboutSection, type AboutFacts, type UsagePingView } from "./about-section";
import { ConnectorSection } from "./connector-section";
import { NotificationsSection } from "./notifications-section";
import { settingsSectionFromParam } from "./sections";
import { SettingsOverview } from "./settings-overview";
import { SettingsScreen } from "./settings-screen";
import { SignInSection } from "./sign-in-section";
import { listProfiles, profileSearchDefaults } from "@/lib/profiles";
import { listChannels, listDeliveries } from "@/lib/notifications/store";
import { TRACKED } from "@/lib/tracked-only";

export const metadata: Metadata = { title: "Settings" };

/** Settings (PRD §6.8); the section is in `?section=` (E10-1), and without one the overview (E34-2). */
export default async function SettingsPage({ searchParams }: PageProps<"/settings">) {
  const params = await searchParams;
  const section = settingsSectionFromParam(params.section);
  const [settings, status, aiView] = await Promise.all([loadSettings(), loadSettingsStatus(), section === "ai" ? loadAiSettingsView() : null]);

  return (
    <SettingsScreen
      section={section}
      status={status}
      aside={aiView ? <AiDataFlows initial={{ provider: aiView.provider, baseUrl: aiView.baseUrl }} /> : section === "jobs" ? <PortalCatalog /> : undefined}
    >
      {section === "overview" ? (
        <SettingsOverview status={status} />
      ) : aiView ? (
        <>
          <AiProviderSection initial={aiView} />
          <AiBehaviour initial={{ creativity: settings.creativity, strict: settings.strict, showDiff: settings.showDiff, dailyNoteAi: settings.dailyNoteAi }} />
        </>
      ) : section === "jobs" ? (
        <JobSearchSection
          initial={await jobSearchViewWithUpdates()}
          archiveDays={settings.archiveAfterDays}
          blocked={(await listBlockedCompanies()).map(({ id, name }) => ({ id, name }))}
        />
      ) : section === "scoring" ? (
        <ScoringSection initial={scoringView(await loadScoringConfig())} />
      ) : section === "agent" ? (
        <>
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
          source={agentPortal(await loadJobSearchConfig())}
          sources={agentPortals(await loadJobSearchConfig())}
          scoring={await scoringReadiness()}
          countries={COUNTRIES}
          timeZone={await lastKnownTimeZone()}
          onlyWhileOpen={isDesktopApp()}
        />
        <AutopilotSection initial={await loadAutopilotSettings(settings)} />
        </>
      ) : section === "notifications" ? (
        <NotificationsSection initial={{ channels: await listChannels(), log: await listDeliveries() }} onlyWhileOpen={isDesktopApp()} />
      ) : section === "google" ? (
        <>
          <GoogleNotice outcome={typeof params.google === "string" ? params.google : null} />
          <GoogleSection
            connection={await googleView()}
            client={await googleClientView()}
            browserTimeZone={(await userTimeZone()) ?? null}
            redirectUri={redirectUri(await requestOrigin())}
            publicUrlSet={Boolean(env.DOSSIER_PUBLIC_URL)}
            inDesktopApp={isDesktopApp()}
            initial={{
              gmailRead: settings.gmailRead,
              gmailScope: settings.gmailScope,
              gmailInterval: settings.gmailInterval,
              calendarAvailability: settings.calendarAvailability,
              calendarEvents: settings.calendarEvents,
              calendarId: settings.calendarId,
              workDays: settings.workDays,
              workStart: settings.workStart,
              workEnd: settings.workEnd,
              workTimeZone: settings.workTimeZone,
              slotMinutes: settings.slotMinutes,
              bufferMinutes: settings.bufferMinutes,
            }}
          />
        </>
      ) : section === "mailbox" ? (
        <MailboxSection
          mailbox={await mailboxView()}
          microsoft={await microsoftClientView()}
          redirectUri={microsoftRedirectUri(await requestOrigin())}
          gmailSends={await gmailSends()}
          outcome={typeof params.microsoft === "string" ? params.microsoft : null}
          reading={{ gmailRead: settings.gmailRead, gmailScope: settings.gmailScope, gmailInterval: settings.gmailInterval }}
          onlyWhileOpen={isDesktopApp()}
        />
      ) : section === "connector" ? (
        <ConnectorSection
          initial={{ on: settings.connectorEnabledAt !== null, redirects: settings.connectorRedirects }}
          address={mcpUrl(env.DOSSIER_PUBLIC_URL ?? (await requestOrigin()))}
          inDesktopApp={isDesktopApp()}
        />
      ) : section === "signin" ? (
        <SignInSection
          view={(() => {
            if (isDesktopApp()) return { desktop: true } as const;
            const view = twoStepView();
            return view.on ? { desktop: false, on: true, since: view.since, recoveryLeft: view.recoveryLeft } as const : { desktop: false, on: false } as const;
          })()}
        />
      ) : section === "data" ? (
        <DataSection
          hasApiKey={[settings.apiKeyEnc, settings.jsearchKeyEnc, settings.adzunaKeyEnc].some((key) => key !== null) || Object.keys(settings.portalKeysEnc).length > 0}
          exportName={exportFileName()}
          backups={{
            on: settings.nightlyBackup,
            retentionDays: env.DOSSIER_BACKUP_RETENTION_DAYS,
            dir: backupsDir(),
            lastRun: whenRan(await lastNightlyBackup()),
            problem: settings.backupProblem,
            onlyWhileOpen: isDesktopApp(),
          }}
          jobRetentionHours={settings.jobRetentionHours}
        />
      ) : section === "documents" ? (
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
      ) : (
        <AboutSection
          facts={await aboutFacts()}
          usagePing={await usagePingView()}
          updates={{ daily: settings.updateCheck, available: availableUpdate(settings) }}
        />
      )}
    </SettingsScreen>
  );
}

/** hunt: whether Gmail sends, so a mailbox is only read (mail/route.ts). */
async function gmailSends() {
  const google = await googleView();
  return google.status === "connected" && google.canSend && !google.signInProblem;
}

/** What scores the job agent's postings, and whether it's set up (#274). */
async function scoringReadiness() {
  const config = await loadScoringConfig();
  return { scorer: config.scorer, ready: (await scoringProblem(config)) === null };
}




/** The file name preview uses your name and your latest application, or sample values (SET-8). */
async function filePreview() {
  const [name, latest] = await Promise.all([
    loadProfileName(),
    prisma.application.findFirst({ where: { ...TRACKED, awaitingReview: false }, orderBy: { createdAt: "desc" }, select: { company: true, role: true } }),
  ]);
  return {
    name: name.trim() || "Jane Doe",
    company: latest?.company.trim() || "Ledgerly",
    role: latest?.role.trim() || "Senior Product Designer",
  };
}


/** "12.4 MB" */
function formatBytes(bytes: number): string {
  const units = ["B", "KB", "MB", "GB", "TB"];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${unit === 0 ? value : value.toFixed(1)} ${units[unit]}`;
}

/** The About rows (SET-12). */
async function aboutFacts(): Promise<AboutFacts> {
  const requestHeaders = await headers();
  const host = requestHeaders.get("x-forwarded-host")?.split(",")[0]?.trim() || requestHeaders.get("host") || "Unknown";
  const sqlite = isSqliteUrl(env.DATABASE_URL);
  const [[database], ai, applications] = await Promise.all([
    sqlite
      ? prisma.$queryRaw<{ size: bigint }[]>`SELECT page_count * page_size AS size FROM pragma_page_count(), pragma_page_size()`
      : prisma.$queryRaw<{ size: bigint }[]>`SELECT pg_database_size(current_database()) AS size`,
    loadAiConfig(),
    prisma.application.count({ where: { ...TRACKED, awaitingReview: false } }),
  ]);
  return [
    { label: "Version", value: appVersion },
    { label: "Server", value: host },
    { label: "Database", value: `${sqlite ? "SQLite" : "PostgreSQL"} · ${formatBytes(Number(database.size))}` },
    // hunt: where the password really comes from: the server's settings, or the one chosen on the first run.
    { label: "Sign-in", value: isDesktopApp() ? "none, on this computer" : `${env.DOSSIER_PASSWORD ? "password set by whoever runs hunt (DOSSIER_PASSWORD)" : "password chosen on the first run"}${twoStepView().on ? ", with two-step sign-in" : ""}` },
    { label: "AI", value: [providerOption(ai.provider).name, ai.model].filter(Boolean).join(" · ") },
    { label: "Applications", value: String(applications) },
  ];
}

/** The usage ping's switch in About (#172): the answer in effect, who gave it, and the install ID. */
async function usagePingView(): Promise<UsagePingView> {
  const settings = await loadSettings();
  return { host: USAGE_PING_HOST, ...usagePingChoice(settings), id: settings.usagePingId, production: process.env.NODE_ENV === "production", available: usagePingAvailable() };
}

/** Settings → Job search's portals, each with its update from the catalog (E23-5). */
async function jobSearchViewWithUpdates() {
  const config = await loadJobSearchConfig();
  return jobSearchView(config, await portalUpdates(config));
}
