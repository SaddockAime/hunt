import "server-only";

import { ApplicationOrigin } from "@/generated/prisma/enums";
import { dashboardFigures, HAND_SOURCE, type DashboardApplication, type DashboardFigures, type DashboardOptions } from "@/lib/dashboard";
import { sourceInfo } from "@/lib/job-search/sources";
import { prisma } from "@/lib/prisma";

/**
 * Every dashboard figure, from all applications, archived ones included
 * (E9-6), for a period (E9-8), with the follow-up threshold and time zone
 * for Needs you (E9-9, E28-4).
 */
export async function loadDashboard(options: DashboardOptions = {}, now = new Date()): Promise<DashboardFigures> {
  return dashboardFigures(await loadDashboardApplications(), now, options);
}

/** Every application as the dashboard reads it; agent drafts count once they're approved (#195). */
async function loadDashboardApplications(): Promise<DashboardApplication[]> {
  const applications = await prisma.application.findMany({
    where: { awaitingReview: false },
    select: {
      id: true,
      title: true,
      company: true,
      role: true,
      status: true,
      furthestStage: true,
      archivedAt: true,
      deadline: true,
      sentAt: true,
      nextInterviewAt: true,
      contactedAt: true,
      // hunt: where it came from and how it went out, for "What's working".
      origin: true,
      sentVia: true,
      posting: { select: { source: true } },
      agentCandidate: { select: { source: true } },
      offer: { select: { decideBy: true } },
      createdAt: true,
      updatedAt: true,
      events: { select: { at: true }, orderBy: { at: "desc" }, take: 1 },
    },
  });
  return applications.map((application) => ({
      id: application.id,
      company: application.company.trim(),
      role: application.role.trim() || application.title.trim() || "Untitled application",
      status: application.status,
      furthestStage: application.furthestStage,
      archived: application.archivedAt !== null,
      deadline: application.deadline,
      lastStatusChange: application.events[0]?.at ?? null,
      sentAt: application.sentAt,
      nextInterviewAt: application.nextInterviewAt,
      lastContactAt: application.contactedAt,
      decideBy: application.offer?.decideBy ?? null,
      source: sourceOf(application),
      byAgent: application.origin === ApplicationOrigin.AGENT,
      sentVia: application.sentVia,
      createdAt: application.createdAt,
      updatedAt: application.updatedAt,
    }));
}

/** Where an application's job was found: the portal of its posting, or of the agent's find; or the user's own hand. */
function sourceOf(application: { posting: { source: string } | null; agentCandidate: { source: string } | null }): string {
  const portal = application.posting?.source ?? application.agentCandidate?.source;
  return portal ? sourceInfo(portal).name : HAND_SOURCE;
}
