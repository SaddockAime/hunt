import { Check, TriangleAlert } from "lucide-react";
import type { ReactNode } from "react";

import { ScoreRing } from "@/components/score-ring";
import { buttonClassName } from "@/components/ui/button";
import { cn } from "@/lib/cn";

// hunt: the made-up pictures on the front door. Every one is decoration
// (aria-hidden) with real words beside it, built from the app's own colours
// and rings, so they follow light and dark. Nothing in them is anyone's data.

/** A button as it looks, for a picture: not a control. */
const Faux = ({ children, variant = "secondary" }: { children: ReactNode; variant?: "primary" | "secondary" | "text" }) => (
  <span className={cn(buttonClassName(variant, "sm"), "pointer-events-none h-auto max-w-full flex-none py-1 text-left whitespace-normal")}>{children}</span>
);

const Frame = ({ children, className }: { children: ReactNode; className?: string }) => (
  <div aria-hidden="true" className={cn("rounded-[20px] border border-line bg-surface p-4 shadow-dialog sm:p-5", className)}>
    {children}
  </div>
);

type CardProps = { company: string; role: string; place: string; hit: number; total: number; note?: string; chip?: ReactNode; action?: string };

function Card({ company, role, place, hit, total, note, chip, action }: CardProps) {
  return (
    <div className="flex flex-col gap-1 rounded-[10px] border border-line-card bg-card px-3.5 pt-3 pb-2.5 shadow-control">
      <p className="flex items-center gap-2 text-label text-muted">
        <span className="min-w-0 flex-1 truncate">{company}</span>
        <ScoreRing hit={hit} total={total} size="sm" />
      </p>
      <p className="text-[14.5px] leading-[1.35] font-medium">{role}</p>
      <p className="text-label text-muted">{place}</p>
      <div className="mt-1.5 flex flex-col gap-1.5 border-t border-line pt-2 text-xs">
        {chip}
        {note && <span className="text-muted">{note}</span>}
        {action && (
          <div className="flex">
            <Faux>{action}</Faux>
          </div>
        )}
      </div>
    </div>
  );
}

const Chip = ({ children, actions }: { children: ReactNode; actions?: ReactNode }) => (
  <div className="flex flex-col items-start gap-1.5 rounded-[8px] bg-track px-2.5 py-2">
    <span className="text-pretty">{children}</span>
    {actions && <span className="flex flex-wrap items-center gap-x-1 gap-y-1.5">{actions}</span>}
  </div>
);

const LANES: { label: string; color: string; cards: CardProps[] }[] = [
  { label: "Draft", color: "var(--color-status-draft)", cards: [{ company: "Northwind Logistics", role: "Product Designer", place: "Kigali · Hybrid", hit: 6, total: 8, note: "Apply by Fri 27 Nov · 3 days", action: "Review and send" }] },
  {
    label: "Sent",
    color: "var(--color-status-sent)",
    cards: [
      { company: "Ledgerly", role: "Senior UX Designer", place: "Remote", hit: 5, total: 7, note: "Sent 3 days ago" },
      {
        company: "Oaken Studio",
        role: "Design Lead",
        place: "Nairobi · Hybrid",
        hit: 7,
        total: 9,
        chip: (
          <Chip
            actions={
              <>
                <Faux>Move to Interview</Faux>
                <Faux variant="text">Not now</Faux>
              </>
            }
          >
            They replied. Move to Interview?
          </Chip>
        ),
      },
    ],
  },
  {
    label: "Screening",
    color: "var(--color-status-screening)",
    cards: [
      {
        company: "Brightline Transit",
        role: "UX Researcher",
        place: "Amsterdam",
        hit: 4,
        total: 6,
        chip: <Chip actions={<Faux variant="text">Close as no reply</Faux>}>No news for 34 days.</Chip>,
      },
    ],
  },
  { label: "Interview", color: "var(--color-status-interview)", cards: [{ company: "Quill & Co", role: "Brand Designer", place: "Remote", hit: 8, total: 8, note: "Tomorrow, 14:00 · round 2", action: "Prepare" }] },
  { label: "Offer", color: "var(--color-status-offer)", cards: [{ company: "Maple & Pine", role: "Design Manager", place: "Remote", hit: 7, total: 8, note: "Decide by 15 Dec", action: "Review" }] },
];

/** The whole board, every stage a posting passes through. It scrolls sideways on a narrow screen. */
export function SampleBoard() {
  return (
    <Frame className="overflow-x-auto">
      <div className="grid min-w-[940px] grid-cols-5 gap-3">
        {LANES.map((lane) => (
          <div key={lane.label} className="flex flex-col gap-2.5 rounded-[14px] bg-track/60 p-3">
            <p className="flex items-center gap-2 text-label font-medium">
              <span className="size-2 rounded-full" style={{ background: lane.color }} />
              {lane.label}
              <span className="ml-auto text-muted">{lane.cards.length}</span>
            </p>
            {lane.cards.map((card) => (
              <Card key={card.company} {...card} />
            ))}
          </div>
        ))}
      </div>
    </Frame>
  );
}

const Row = ({ title, meta, hit, total, tag }: { title: string; meta: string; hit: number; total: number; tag: string }) => (
  <div className="flex items-center gap-3 rounded-[10px] border border-line-card bg-card px-3.5 py-3 shadow-control">
    <div className="min-w-0 flex-1">
      <p className="truncate text-[14.5px] font-medium">{title}</p>
      <p className="truncate text-label text-muted">{meta}</p>
    </div>
    <span className="hidden rounded-[6px] bg-track px-1.5 py-0.5 text-xs text-muted sm:inline">{tag}</span>
    <ScoreRing hit={hit} total={total} size="sm" />
  </div>
);

/** Finding roles: a pasted link, and postings with how much of each your profile covers. */
export function SampleFind() {
  return (
    <Frame className="flex flex-col gap-3">
      <div className="flex items-center gap-2">
        <span className="min-w-0 flex-1 truncate rounded-control border border-line-input bg-input px-3 py-2.5 text-sm text-muted">https://careers.example.org/o/product-designer</span>
        <Faux>Fetch</Faux>
      </div>
      <Row title="Product Designer" meta="Northwind Logistics · Kigali · Hybrid" hit={6} total={8} tag="Company board" />
      <Row title="Senior UX Designer" meta="Ledgerly · Remote" hit={5} total={7} tag="Job board" />
      <Row title="Design Lead" meta="Oaken Studio · Nairobi · Hybrid" hit={7} total={9} tag="Daily search" />
    </Frame>
  );
}

const Line = ({ width }: { width: string }) => <span className="block h-1.5 rounded-full bg-track" style={{ width }} />;

/** Tailoring: a resume with what changed for this role, and how well the profile covers it. */
export function SampleTailor() {
  return (
    <Frame className="grid gap-4 sm:grid-cols-[1.25fr_1fr]">
      <div className="flex flex-col gap-3 rounded-[10px] border border-line-card bg-card p-4 shadow-control">
        <div>
          <p className="font-serif text-[20px] leading-tight">Jane Doe</p>
          <p className="text-label text-muted">Product designer · Kigali</p>
        </div>
        <p className="text-meta leading-[1.55]">
          Designer with six years in logistics software, who{" "}
          <mark className="rounded-[4px] bg-primary/15 px-0.5 text-ink">cut a dispatch tool&apos;s training time by half</mark>. Leads small teams and works closely with engineers.
        </p>
        <div className="flex flex-col gap-1.5">
          <Line width="92%" />
          <Line width="78%" />
          <Line width="85%" />
        </div>
      </div>
      <div className="flex flex-col gap-3 text-meta">
        <div className="flex items-center gap-3">
          <ScoreRing hit={6} total={8} size="lg" />
          <p className="leading-[1.4]">6 of 8 requirements covered</p>
        </div>
        <ul className="flex flex-col gap-2">
          {["Design systems", "Stakeholder workshops", "Prototyping in Figma"].map((item) => (
            <li key={item} className="flex items-start gap-2">
              <Check size={15} aria-hidden="true" className="mt-0.5 flex-none text-status-accepted" />
              {item}
            </li>
          ))}
          <li className="flex items-start gap-2 text-muted">
            <TriangleAlert size={15} aria-hidden="true" className="mt-0.5 flex-none text-warning" />
            Not in your profile: warehouse systems
          </li>
        </ul>
      </div>
    </Frame>
  );
}

/** Applying: how the posting asks, what's ready, and the click that stays yours. */
export function SampleApply() {
  const ready = ["Resume, as a PDF", "Cover letter, as a PDF", "Email, written for you to read"];
  return (
    <Frame className="flex flex-col gap-4">
      <div>
        <p className="text-label text-muted">This posting asks for</p>
        <p className="text-[15px] font-medium">An email to jobs@northwind.example</p>
      </div>
      <ul className="flex flex-col gap-2 text-meta">
        {ready.map((item) => (
          <li key={item} className="flex items-center gap-2">
            <Check size={15} aria-hidden="true" className="flex-none text-status-accepted" />
            {item}
          </li>
        ))}
        <li className="flex items-center gap-2 text-muted">
          <Check size={15} aria-hidden="true" className="flex-none text-status-accepted" />
          Employer checked: a real company site, registered in 2016
        </li>
      </ul>
      <div className="flex flex-wrap gap-2 border-t border-line pt-3">
        <Faux variant="primary">Open in mail app</Faux>
        <Faux>I sent it myself</Faux>
      </div>
    </Frame>
  );
}

/** Following: a reply noted, with the move it suggests, and a quiet one. */
export function SampleFollow() {
  return (
    <Frame className="flex flex-col gap-3">
      <div className="flex flex-col gap-1 rounded-[10px] border border-line-card bg-card p-4 shadow-control">
        <p className="text-label text-muted">Oaken Studio · Design Lead · yesterday</p>
        <p className="text-[14.5px] font-medium">You noted a reply: a 45-minute call next week.</p>
      </div>
      <Chip
        actions={
          <>
            <Faux>Move to Interview</Faux>
            <Faux variant="text">Leave it as it is</Faux>
          </>
        }
      >
        Move to Interview?
      </Chip>
      <div className="flex flex-col gap-1 rounded-[10px] border border-line-card bg-card p-4 shadow-control">
        <p className="text-label text-muted">Brightline Transit · UX Researcher</p>
        <p className="text-[14.5px] font-medium">No news for 34 days.</p>
      </div>
      <div className="flex flex-wrap gap-2">
        <Faux>Draft a follow-up</Faux>
        <Faux variant="text">Close as no reply</Faux>
      </div>
    </Frame>
  );
}
