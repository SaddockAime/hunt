import Link from "next/link";

import { BrandMark } from "@/components/brand-mark";
import { ColorSchemeButton } from "@/components/color-scheme-button";
import { buttonClassName } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import type { ColorScheme } from "@/lib/ui-preferences";
import type { WhereHuntRuns } from "@/lib/where-hunt-runs";

import { SampleApply, SampleBoard, SampleFind, SampleFollow, SampleTailor } from "./home-sample";

// hunt: the page everyone sees first, before signing in or setting anything
// up (proxy.ts sends signed-out visitors here). It says in a few lines what
// hunt is, shows it with a sample (never anyone's data), and says where this
// copy keeps what you give it. Static: it reads nothing and holds nothing.

const SOURCE = "https://github.com/SaddockAime/hunt";

type Props = {
  where: WhereHuntRuns;
  /** A password has been chosen: sign in. Not yet: set this copy up. */
  passwordSet: boolean;
  /** The scheme chosen last, if any: the switch starts from it. */
  colorScheme?: ColorScheme;
};

const FEATURES = [
  {
    title: "Find",
    heading: "Find roles worth your time",
    text: "Turn on the job sources you like, company boards included, and let the job agent look each morning. Or paste the link to one posting you've seen, and hunt reads it for you. Each role shows how many of its requirements your profile covers.",
    picture: <SampleFind />,
  },
  {
    title: "Tailor",
    heading: "A resume and letter for each role",
    text: "Written from your own profile, in your voice, for that posting. A claim your profile can't back up is flagged before you see it, so nothing you send says what isn't true.",
    picture: <SampleTailor />,
  },
  {
    title: "Apply",
    heading: "Apply the way the posting asks",
    text: "By email or on the employer's own page: hunt shows which, gets the documents ready and checks the employer. You press send, or tell hunt you sent it yourself.",
    picture: <SampleApply />,
  },
  {
    title: "Follow",
    heading: "Know where every application stands",
    text: "Connect a mailbox and hunt reads the replies, suggests the move (Interview, Rejected…) and can draft an answer. Quiet for too long? It offers to close it. Nothing moves without your click.",
    picture: <SampleFollow />,
  },
] as const;

const ALSO = [
  "Paste a link to one posting",
  "A CV and cover letter for a kind of role, with no job in mind",
  "Interview preparation",
  "Follow-up reminders",
  "Notifications by email, webhook or ntfy",
  "Install it on your phone",
  "Export and backups",
  "Two-step sign-in",
];

const KEEPS = (where: WhereHuntRuns) => [
  {
    title: where === "computer" ? "It stays on this computer" : "It stays on this server",
    text:
      where === "computer"
        ? "Your profile, applications and mail are kept in hunt's own folder on this computer. Nothing about you is sent to hunt's makers: there's no account to make and nothing counts your visits."
        : "Your profile, applications and mail are kept in this copy's own folder, on the server it runs on. Nothing about you is sent to hunt's makers: there are no accounts here and nothing counts your visits.",
  },
  { title: "You hold the pen", text: "hunt never sends an application, or presses Submit, on its own. Every send is your click, after you've read what goes." },
  { title: "Your AI, your key", text: "Use the AI provider you choose, or a model running on your own computer. A key you save is stored encrypted and never shown again." },
] as const;

export function HomeView({ where, passwordSet, colorScheme }: Props) {
  const start = passwordSet ? { href: "/login", label: "Sign in" } : { href: "/first-run", label: "Set up your copy" };
  return (
    <div className="min-h-screen bg-surface text-ink">
      <header className="mx-auto flex w-full max-w-[1120px] items-center gap-3 px-6 py-5 sm:px-8">
        <BrandMark className="size-8" />
        <span className="font-serif text-[22px] font-medium tracking-[-0.01em]">hunt</span>
        <span className="ml-auto flex items-center gap-2">
          <ColorSchemeButton serverScheme={colorScheme} />
          <Link href={start.href} className={buttonClassName("secondary", "md")}>
            {start.label}
          </Link>
        </span>
      </header>

      <main className="mx-auto flex w-full max-w-[1120px] flex-col gap-20 px-6 pt-10 pb-24 sm:px-8 sm:pt-16">
        <section className="flex max-w-[680px] flex-col gap-6">
          <h1 className="font-serif text-[44px] leading-[1.05] font-normal tracking-[-0.02em] text-balance sm:text-[60px]">Your job search, kept with you.</h1>
          <p className="text-[17px] leading-[1.6] text-pretty text-muted">
            hunt finds roles that fit you, writes a resume and cover letter for each one from your own profile, and keeps track of every reply. You read everything. You press every send.
          </p>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-3 pt-1">
            <Link href={start.href} className={buttonClassName("primary", "lg")}>
              {start.label}
            </Link>
            <a href="#how" className="text-field underline underline-offset-4 hover:text-ink">
              How it works
            </a>
          </div>
          <p className="text-meta text-muted">
            {where === "computer"
              ? "This copy of hunt runs on your own computer. Only you can open it."
              : passwordSet
                ? "This is a private copy of hunt, running on its own server. Only its owner can sign in."
                : "This copy of hunt is new and has no owner yet. Whoever runs it chooses its password with a setup code only they can read."}
          </p>
        </section>

        <section className="flex min-w-0 flex-col gap-4">
          <SampleBoard />
          <p className="text-meta text-muted">A sample board with made-up postings. Yours fills with your own. Drag a card to another stage, or take the move a reply suggests.</p>
        </section>

        <div id="how" className="flex scroll-mt-8 flex-col gap-20">
          {FEATURES.map((feature, index) => (
            <section key={feature.title} aria-labelledby={`feature-${feature.title}`} className="grid min-w-0 items-center gap-8 md:grid-cols-2 md:gap-12">
              <div className={cn("flex min-w-0 flex-col gap-3", index % 2 === 1 && "md:order-2")}>
                <p className="text-label font-medium tracking-wide text-muted uppercase">
                  {index + 1} · {feature.title}
                </p>
                <h2 id={`feature-${feature.title}`} className="font-serif text-[30px] leading-[1.15] font-normal tracking-[-0.01em] text-balance">
                  {feature.heading}
                </h2>
                <p className="text-field leading-[1.65] text-pretty text-muted">{feature.text}</p>
              </div>
              <div className={cn("min-w-0", index % 2 === 1 && "md:order-1")}>{feature.picture}</div>
            </section>
          ))}
        </div>

        <section className="flex flex-col gap-4">
          <h2 className="font-serif text-[24px] leading-[1.2] font-medium tracking-[-0.01em]">And more</h2>
          <ul className="flex flex-wrap gap-2">
            {ALSO.map((item) => (
              <li key={item} className="rounded-full border border-line bg-card px-3.5 py-1.5 text-meta">
                {item}
              </li>
            ))}
          </ul>
        </section>

        <section className="flex flex-col gap-8">
          <h2 className="font-serif text-[30px] leading-[1.15] font-normal tracking-[-0.01em]">What you give it stays yours</h2>
          <div className="grid gap-5 sm:grid-cols-3">
            {KEEPS(where).map((item) => (
              <div key={item.title} className="flex flex-col gap-2 rounded-card border border-line bg-card p-6">
                <h3 className="text-[16px] font-medium">{item.title}</h3>
                <p className="text-field leading-[1.6] text-pretty text-muted">{item.text}</p>
              </div>
            ))}
          </div>
        </section>
      </main>

      <footer className="border-t border-line">
        <div className="mx-auto flex w-full max-w-[1120px] flex-wrap items-center gap-x-6 gap-y-2 px-6 py-6 text-meta text-muted sm:px-8">
          <span>Free software, AGPL-3.0</span>
          <a href={SOURCE} target="_blank" rel="noopener noreferrer" className="underline underline-offset-3 hover:text-ink">
            Source
          </a>
          <a href={`${SOURCE}/blob/main/PRIVACY.md`} target="_blank" rel="noopener noreferrer" className="underline underline-offset-3 hover:text-ink">
            Privacy
          </a>
          <a href={`${SOURCE}/blob/main/SECURITY.md`} target="_blank" rel="noopener noreferrer" className="underline underline-offset-3 hover:text-ink">
            Security
          </a>
        </div>
      </footer>
    </div>
  );
}
