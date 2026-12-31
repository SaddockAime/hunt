import type { Metadata } from "next";

import { isAiUsable } from "@/lib/ai/config";
import { loadAnswers } from "@/lib/answers-data";
import { loadProfile } from "@/lib/profile-data";
import { COUNTRIES } from "@/lib/job-search/countries";
import { loadDemand } from "@/lib/demand";
import { loadRoleUsage } from "@/lib/role-usage";
import { listProfiles, loadProfileLevels, loadProfileSettings, loadProfileWorkplace, openProfileId } from "@/lib/profiles";

import { ProfileEditor } from "./profile-editor";
import { sectionFromParam } from "./sections";

export const metadata: Metadata = { title: "Profile" };

/**
 * The profile editor; the current section is in `?section=` (E4-1), and the
 * profile in `?profile=`, or else the one last opened (E24-2).
 */
export default async function ProfilePage({ searchParams }: PageProps<"/profile">) {
  const { section, profile: asked } = await searchParams;
  const profileId = await openProfileId(typeof asked === "string" ? asked : null);
  const [profile, answers, settings, profiles, levels, workplace, roleUsage, demand, canGuess] = await Promise.all([
    loadProfile(profileId),
    loadAnswers(),
    loadProfileSettings(profileId),
    listProfiles(),
    loadProfileLevels(profileId),
    loadProfileWorkplace(profileId),
    loadRoleUsage(profileId),
    loadDemand(profileId),
    isAiUsable(),
  ]);
  return (
    <ProfileEditor
      key={profileId}
      profileId={profileId}
      profiles={profiles}
      levels={levels}
      workplace={workplace}
      countries={COUNTRIES}
      initial={profile}
      initialAnswers={answers}
      section={sectionFromParam(section, profile.customSections)}
      order={{ experience: settings.experienceOrder, projects: settings.projectOrder, education: settings.educationOrder, skills: settings.skillOrder }}
      sections={settings.resumeSections}
      roleUsage={roleUsage}
      demand={demand}
      canGuess={canGuess}
    />
  );
}
