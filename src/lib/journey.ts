import { ApplicationStatus, FunnelStage } from "@/generated/prisma/enums";
import { formatShortDate } from "@/lib/dates";
import { FUNNEL_STAGES, statusInfo } from "@/lib/status";

// hunt: an application's journey at a glance: Draft → Sent → Screening →
// Interview → Offer, each with the day it got there, and how it ended when
// it has. Read from its status history, so it says the same as the timeline.

type JourneyStep = {
  key: "DRAFT" | "SENT" | "SCREENING" | "INTERVIEW" | "OFFER";
  label: string;
  /** It got this far. */
  reached: boolean;
  /** Where it is now. */
  current: boolean;
  /** The day it got there, "3 Oct"; null when it didn't, or went past it without stopping. */
  date: string | null;
};

export type Journey = {
  steps: JourneyStep[];
  /** How it ended, once it has: accepted, rejected or declined, and when. */
  ended: { status: "ACCEPTED" | "REJECTED" | "DECLINED"; label: string; date: string | null } | null;
};

const STEPS = [FunnelStage.SENT, FunnelStage.SCREENING, FunnelStage.INTERVIEW, FunnelStage.OFFER] as const;
const rank = (stage: FunnelStage | null) => (stage === null ? -1 : FUNNEL_STAGES.indexOf(stage));
const CLOSED: readonly ApplicationStatus[] = [ApplicationStatus.ACCEPTED, ApplicationStatus.REJECTED, ApplicationStatus.DECLINED];

export function journey(
  application: {
    status: ApplicationStatus;
    furthestStage: FunnelStage | null;
    sentAt: Date | null;
    createdAt: Date;
    /** Its status changes, in any order. */
    events: readonly { to: ApplicationStatus; at: Date }[];
  },
  now = new Date(),
): Journey {
  const events = [...application.events].sort((a, b) => a.at.getTime() - b.at.getTime());
  /** The first time it moved to a status. */
  const first = (status: ApplicationStatus) => events.find((event) => event.to === status)?.at ?? null;
  /** The last time: how it ended is its latest move there. */
  const last = (status: ApplicationStatus) => events.findLast((event) => event.to === status)?.at ?? null;
  const day = (date: Date | null) => (date ? formatShortDate(date, now) : null);
  const closed = CLOSED.includes(application.status);

  const steps: JourneyStep[] = [
    { key: "DRAFT", label: "Draft", reached: true, current: application.status === ApplicationStatus.DRAFT, date: day(application.createdAt) },
    ...STEPS.map((stage): JourneyStep => {
      const reached = rank(application.furthestStage) >= rank(stage);
      return {
        key: stage,
        label: statusInfo(stage).label,
        reached,
        current: application.status === stage,
        date: reached ? day(stage === FunnelStage.SENT ? (application.sentAt ?? first(stage)) : first(stage)) : null,
      };
    }),
  ];

  return {
    steps,
    ended: closed ? { status: application.status as "ACCEPTED" | "REJECTED" | "DECLINED", label: statusInfo(application.status).label, date: day(last(application.status)) } : null,
  };
}
