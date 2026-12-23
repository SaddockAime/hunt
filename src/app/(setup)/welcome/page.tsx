import type { Metadata } from "next";
import Link from "next/link";

import { buttonClassName } from "@/components/ui/button";
import { verifySession } from "@/lib/auth/session";
import { isAiConfigured, isAiUsable, loadAiConfig, loadAiSettingsView } from "@/lib/ai/config";
import { enabledPortals, jobSearchView, loadJobSearchConfig } from "@/lib/job-search/config";
import { COUNTRIES, countryCodeFor } from "@/lib/job-search/countries";
import { portalNames } from "@/lib/job-search/sources";
import { BUILT_IN_PORTALS } from "@/lib/portals/built-in";
import { catalogView, readCatalog } from "@/lib/portals/catalog";
import { loadInstalledPortals } from "@/lib/portals/installed";
import { loadProfileCountry, loadProfileName } from "@/lib/profile-data";
import { SCORER_INFO } from "@/lib/scoring/scorers";
import { jobRetentionLabel } from "@/lib/settings";
import { loadScoringConfig, scoringView } from "@/lib/scoring/config";
import { providerOption } from "@/lib/ai/provider-options";
import { env } from "@/lib/env";
import { redirectUri } from "@/lib/google/oauth";
import { firstProfileId, loadProfileLevels } from "@/lib/profiles";
import { loadSettings } from "@/lib/settings-data";
import { loadMailAccount } from "@/lib/mail/account";
import { googleClientView, googleView, requestOrigin } from "@/lib/settings-views";
import { aiChoice, choiceOf } from "@/lib/setup/ai-choices";
import { googleAddressProblem } from "@/lib/setup/google";
import { setupHref, setupStepFromParam } from "@/lib/setup-guide";

import { ProfileImport } from "../../(app)/profile/import/profile-import";
import { AiStep } from "./ai-step";
import { EmailStep } from "./email-step";
import { GoogleStep } from "./google-step";
import { JobsStep } from "./jobs-step";
import { ScoringStep } from "./scoring-step";
import { SetupFrame } from "./setup-frame";

export const metadata: Metadata = { title: "Set up hunt" };

/** The setup guide (E21); the step is in `?step=`, else where it was left. */
export default async function WelcomePage({ searchParams }: PageProps<"/welcome">) {
  // The layout checks too; this is the check next to the data (E11-5).
  await verifySession();
  const [{ step: param, google, job }, settings] = await Promise.all([searchParams, loadSettings()]);
  const step = setupStepFromParam(param, settings.setupGuide);

  if (step === "start") {
    return (
      <SetupFrame
        step="start"
        title="Welcome to hunt"
        complete
        lead={
          <>
            <p>
              A few steps get it ready: an AI to write your resumes and letters, your profile, where to look for jobs, how to judge them, and
              how to send your applications.
            </p>
            <p className="mt-3">
              Each step says where to go, what to click and what to copy back here. You can skip any of them and come back later from Settings.
            </p>
          </>
        }
      >
        <div>
          <Link href={setupHref("ai")} className={buttonClassName("primary", "md", "hover:text-on-primary")}>
            Let&apos;s start →
          </Link>
        </div>
      </SetupFrame>
    );
  }

  if (step === "done") {
    const [usable, view, jobs, scoring, connection, name, mailbox] = await Promise.all([
      isAiUsable(),
      loadAiSettingsView(),
      loadJobSearchConfig(),
      loadScoringConfig(),
      googleView(),
      loadProfileName(),
      loadMailAccount(),
    ]);
    const choice = choiceOf(view.provider, view.baseUrl);
    const rows = [
      { label: "AI", value: usable ? (choice ? aiChoice(choice).name : providerOption(view.provider).name) : null, href: "/settings?section=ai" },
      { label: "Profile", value: name.trim() || null, href: "/profile" },
      { label: "Job search", value: portalNames(enabledPortals(jobs)) || null, href: "/settings?section=jobs" },
      { label: "Scoring", value: SCORER_INFO[scoring.scorer].name, href: "/settings?section=scoring" },
      // hunt: how applications go out by email: Google, a mailbox, or the mail app, which needs nothing.
      {
        label: "Email",
        value: connection.status === "connected" ? connection.email : (mailbox?.email ?? "Your mail app"),
        href: connection.status === "connected" ? "/settings?section=google" : "/settings?section=mailbox",
      },
    ];
    return (
      <SetupFrame step="done" title="You're all set" complete lead="Anything you skipped waits in Settings, and so does this guide, under About.">
        <dl className="flex max-w-[560px] flex-col rounded-card border border-line-card bg-card px-6 py-2">
          {rows.map((row) => (
            <div key={row.label} className="flex items-center justify-between gap-4 border-t border-line py-3 text-sm first:border-t-0">
              <dt className="font-medium">{row.label}</dt>
              <dd className="flex items-center gap-3 text-right">
                <span className={row.value ? "" : "text-muted"}>{row.value ?? "Not set up"}</span>
                <Link href={row.href} className="text-meta text-muted underline underline-offset-2 hover:text-ink">
                  Change <span className="sr-only">{row.label}</span>
                </Link>
              </dd>
            </div>
          ))}
        </dl>
        <div className="flex flex-wrap items-center gap-3">
          {name.trim() ? (
            <Link href="/new?fresh=1" className={buttonClassName("primary", "md", "hover:text-on-primary")}>
              Start your first application
            </Link>
          ) : (
            <Link href="/profile" className={buttonClassName("primary", "md", "hover:text-on-primary")}>
              Fill in your profile
            </Link>
          )}
          <Link href="/" className={buttonClassName("secondary")}>
            Go to the dashboard
          </Link>
        </div>
      </SetupFrame>
    );
  }

  if (step === "ai") {
    const [usable, view] = await Promise.all([isAiUsable(), loadAiSettingsView()]);
    const choice = choiceOf(view.provider, view.baseUrl);
    return (
      <SetupFrame
        step="ai"
        title="Choose an AI, or not"
        complete={usable}
        lead={
          <>
            <p>
              hunt works without one, for free: postings are scored by the basic match, and your resume and cover letters are made from your base resume
              and a letter template, all on this computer. Press <strong className="font-medium text-ink">Continue without AI</strong> for that; you can add
              an AI later in Settings.
            </p>
            <p className="mt-2">
              With one, it reads job postings and writes a tailored resume and cover letter for each job. Pick what matters most to you, and the guide
              shows you where to go, what to click and what to copy back here.
            </p>
          </>
        }
      >
        <AiStep
          current={{
            usable,
            name: choice ? aiChoice(choice).name : providerOption(view.provider).name,
            model: view.model,
            choice,
            fromEnv: !settings.provider && Boolean(env.DOSSIER_AI_PROVIDER),
          }}
        />
      </SetupFrame>
    );
  }

  if (step === "jobs") {
    // The catalog, read now if it's been a minute (E23-4); its reviewed portals are listed beside the built-ins.
    await readCatalog({ force: true });
    const [config, country, installed] = await Promise.all([loadJobSearchConfig(), loadProfileCountry(), loadInstalledPortals()]);
    const view = jobSearchView(config);
    const catalog = await catalogView(new Map(installed.map((portal) => [portal.config.id, portal.config.version])), new Set(BUILT_IN_PORTALS.map((portal) => portal.id)));
    return (
      <SetupFrame
        step="jobs"
        title="Where to look for jobs"
        complete={view.portals.some((portal) => portal.on)}
        lead="Positions and the job agent search the portals you pick for postings that fit you. You can also paste any posting you find yourself."
      >
        {/* Named here: the browser's ICU can name a few countries differently from the server's. */}
        <JobsStep initial={view} countries={COUNTRIES} country={countryCodeFor(country)} catalog={catalog.readAt ? catalog.portals : null} />
      </SetupFrame>
    );
  }

  if (step === "scoring") {
    const [view, aiUsable] = await Promise.all([loadScoringConfig().then(scoringView), isAiUsable()]);
    return (
      <SetupFrame
        step="scoring"
        title="How to judge a posting"
        complete={(view.scorer === "AI" && aiUsable) || view.scorer === "BASIC" || view.keys[view.scorer] === "set" || view.keys[view.scorer] === "env"}
        lead="Score in Positions and the job agent say how well a posting fits your profile, so you can see the good ones first. Without an AI, the basic match scores them for free. Tailored resumes and letters are written by your AI; without one, you make them from your base resume."
      >
        <ScoringStep initial={view} aiUsable={aiUsable} />
      </SetupFrame>
    );
  }

  if (step === "google") {
    const [connection, client, origin, mailbox] = await Promise.all([googleView(), googleClientView(), requestOrigin(), loadMailAccount()]);
    const uri = redirectUri(origin);
    const connected =
      connection.status === "connected" ? { via: "google" as const, email: connection.email } : mailbox ? { via: "mailbox" as const, email: mailbox.email } : null;
    return (
      <SetupFrame
        step="google"
        title="Sending your applications"
        complete={connected !== null}
        lead="Optional. When a posting asks for an email, hunt writes it for you. Choose how it goes out: from your own mail app needs no setup at all. Nothing is ever sent without your click."
      >
        <EmailStep
          connected={connected}
          google={
            <GoogleStep
              connection={connection}
              client={client}
              redirectUri={uri}
              addressProblem={googleAddressProblem(uri)}
              outcome={typeof google === "string" ? google : null}
            />
          }
        />
      </SetupFrame>
    );
  }

  const [aiReady, ai, name] = await Promise.all([isAiConfigured(), loadAiConfig(), loadProfileName()]);
  return (
    <SetupFrame
      step="profile"
      title="Your profile"
      complete={Boolean(name.trim())}
      lead={
        name.trim()
          ? "Your profile already has your name. Importing a resume adds to it or replaces it: you choose once you've seen what was found."
          : "Everything hunt writes is built from your profile: your roles, skills and education. Start it from a resume you already have, or skip this step and fill it in yourself."
      }
    >
      <ProfileImport
        profileId={await firstProfileId()}
        needsLevels={!(await loadProfileLevels())}
        aiReady={aiReady}
        provider={ai.provider}
        initialJobId={typeof job === "string" ? job : null}
        keptFor={jobRetentionLabel(settings.jobRetentionHours)}
        inGuide
      />
    </SetupFrame>
  );
}
