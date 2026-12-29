import type { Metadata } from "next";
import Link from "next/link";

import { buttonClassName } from "@/components/ui/button";
import { isAiConfigured, loadAiConfig } from "@/lib/ai/config";
import { verifySession } from "@/lib/auth/session";
import { COUNTRIES, countryCodeFor } from "@/lib/job-search/countries";
import { defaultSearch, latestRole } from "@/lib/job-search/search";
import { prisma } from "@/lib/prisma";
import { loadProfileCountry, loadProfileName } from "@/lib/profile-data";
import { firstProfileId, loadProfileLevels } from "@/lib/profiles";
import { jobRetentionLabel } from "@/lib/settings";
import { loadSettings } from "@/lib/settings-data";
import { setupHref, setupStepFromParam } from "@/lib/setup-guide";

import { ProfileImport } from "../../(app)/profile/import/profile-import";
import { JobsStep } from "./jobs-step";
import { SetupFrame } from "./setup-frame";

export const metadata: Metadata = { title: "Set up hunt" };

/** The country searched when the profile names none. */
const DEFAULT_COUNTRY = "rw";

/** The setup guide; the step is in `?step=`, else where it was left. */
export default async function WelcomePage({ searchParams }: PageProps<"/welcome">) {
  // The layout checks too; this is the check next to the data (E11-5).
  await verifySession();
  const [{ step: param, job }, settings] = await Promise.all([searchParams, loadSettings()]);
  const step = setupStepFromParam(param, settings.setupGuide);

  if (step === "start") {
    return (
      <SetupFrame step="start" title="Welcome to hunt" lead="Add your CV, say what work you want, and see the jobs. It takes a few minutes, and needs no AI key.">
        <div>
          <Link href={setupHref("profile")} className={buttonClassName("primary", "md", "hover:text-on-primary")}>
            Let&apos;s start →
          </Link>
        </div>
      </SetupFrame>
    );
  }

  if (step === "profile") {
    const [aiReady, ai, name, levels] = await Promise.all([isAiConfigured(), loadAiConfig(), loadProfileName(), loadProfileLevels()]);
    return (
      <SetupFrame
        step="profile"
        title="Your CV"
        complete={Boolean(name.trim())}
        lead={
          name.trim()
            ? "Your profile already has your name. Importing a CV adds to it or replaces it: you choose once you've seen what was found."
            : "Your resume and cover letters are made from your profile: your jobs, skills and education. Start it from a CV you already have, or skip this and fill it in later."
        }
      >
        <ProfileImport
          profileId={await firstProfileId()}
          needsLevels={!levels}
          aiReady={aiReady}
          provider={ai.provider}
          initialJobId={typeof job === "string" ? job : null}
          keptFor={jobRetentionLabel(settings.jobRetentionHours)}
          inGuide
        />
      </SetupFrame>
    );
  }

  const [country, levels, experience, fields] = await Promise.all([
    loadProfileCountry(),
    loadProfileLevels(),
    prisma.experience.findMany({ select: { role: true, current: true, startYear: true, startMonth: true, endYear: true, endMonth: true } }),
    prisma.profileField.findMany({ where: { key: "city" } }),
  ]);
  const query = defaultSearch({ role: latestRole(experience), city: fields[0]?.value ?? "", country });
  return (
    <SetupFrame step="jobs" title="The work you want" lead="hunt searches the job sources for it. You can also paste any job you find yourself.">
      {/* Named here: the browser's ICU can name a few countries differently from the server's. */}
      <JobsStep initial={{ ...query, country: countryCodeFor(country) || DEFAULT_COUNTRY }} levels={levels} countries={COUNTRIES} />
    </SetupFrame>
  );
}
