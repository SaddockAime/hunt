import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";

import { PageHeader } from "@/components/page-header";
import { installCommands, installKind } from "@/lib/install-kind";

export const metadata: Metadata = { title: "Help" };

/** The page's parts, in order; each has an id to link to, e.g. /help#words. */
const HELP_SECTIONS = [
  { id: "start", title: "Your first week with hunt" },
  { id: "find", title: "Finding jobs" },
  { id: "apply", title: "Applying" },
  { id: "track", title: "Keeping track" },
  { id: "mail", title: "Your mailbox and calendar" },
  { id: "phone", title: "On your phone" },
  { id: "words", title: "Words hunt uses" },
  { id: "privacy", title: "Your data" },
  { id: "trouble", title: "When something doesn't work" },
] as const;

const WORDS: readonly [string, string][] = [
  ["Score", "How well a posting fits your profile, out of 100, with its reasons. The basic scorer runs on your server; your AI or a scoring service scores more sharply."],
  ["Coverage", "How many of a posting's requirements your profile shows, such as “5 of 7 covered”. The ring next to a posting draws it."],
  ["Job agent", "Searches your saved searches every morning, scores what's new, and can prepare drafts for the best. It never applies: you look at its finds on the Agent screen."],
  ["Best finds", "The agent's postings that scored above your threshold, best first. Quick review goes through them one at a time."],
  ["Draft", "An application that isn't sent yet: its resume, cover letter and email, which you can read and change."],
  ["To apply", "The drafts you approved that have their documents, ready to send. Start applying goes through them one at a time."],
  ["I applied", "What you press once you've sent an application yourself. hunt records it; it never sends an application on its own."],
  ["Scam check", "Signs of a fake job in a posting's wording, such as a fee to apply or contact only over WhatsApp. It can miss one, and can warn about a real job."],
  ["Reads as generic", "A line in a letter that sounds like stock wording or machine writing. It's marked “~” in the document, with a plainer way to say it."],
  ["Base resume", "Your resume before it's tailored to a posting. Each application starts from it."],
  ["Set of documents", "A resume and cover letter made for a kind of role, kept in Documents. It isn't an application: it's never on the board, and nothing is sent from it."],
];

/**
 * hunt: Help. What each part of hunt does, in plain words, the first steps,
 * and the words it uses. The dashboard's Get started list and Settings link
 * here; everything also works without reading it.
 */
export default function HelpPage() {
  // hunt: the commands for this kind of install (install-kind.ts); none in the desktop app.
  const commands = installCommands(installKind());
  return (
    <>
      <PageHeader title="Help" description="What each part of hunt does, in plain words. hunt never sends an application on its own: every send is yours." />
      <div className="flex max-w-[820px] flex-col gap-10 px-4 pb-[72px] md:px-10">
        <nav aria-label="On this page" className="rounded-card border border-line-card bg-card px-5 py-4">
          <ul className="grid grid-cols-1 gap-x-6 gap-y-1.5 text-control sm:grid-cols-2">
            {HELP_SECTIONS.map((section) => (
              <li key={section.id}>
                <a href={`#${section.id}`} className="underline-offset-2 hover:underline">
                  {section.title}
                </a>
              </li>
            ))}
          </ul>
        </nav>

        <Section id="start">
          <ol className="flex list-decimal flex-col gap-2 pl-5">
            <li>
              <To href="/profile">Fill in your profile</To>, or import it from your CV. Set the levels you&apos;re applying for and where
              you want to work: scoring and the job agent wait for them.
            </li>
            <li>
              <To href="/settings?section=jobs">Turn on job sources</To>. We Work Remotely and FreeHire need no key; ReliefWeb needs an
              app name it approves, so ask for it early.
            </li>
            <li>
              <To href="/jobs">Search in Positions</To>, save the postings you like, and turn on the{" "}
              <To href="/settings?section=agent">job agent</To> to search for you each morning.
            </li>
            <li>
              Make your first application: paste a posting in <To href="/new">New application</To>. With AI, hunt writes a tailored
              resume and letter; without, it starts from your base resume and your letter template.
            </li>
            <li>
              Read it, change what you like, approve it, and send it yourself from <To href="/apply">To apply</To>.
            </li>
            <li>
              <To href="/settings?section=data">Export a backup</To> and keep the file somewhere safe.
            </li>
          </ol>
          <p>The dashboard&apos;s Get started list ticks these off as you go.</p>
        </Section>

        <Section id="find">
          <p>
            <To href="/jobs">Positions</To> searches the job sources you switched on, at once, and shows each job once even when several
            sources list it. Each posting gets a score and a scam check. <To href="/startups">Startups</To> lists young companies that are
            hiring, with the addresses they publish for applications.
          </p>
          <p>
            The <To href="/agent">job agent</To> runs your saved searches every morning (07:00 unless you choose another hour), scores what
            it finds, and keeps the best for you. Quick review goes through them one at a time: Apply prepares a draft, Skip dismisses the
            posting, Later keeps it.
          </p>
          <p>
            <strong className="font-medium">Never show this company</strong> keeps a company out of every list for good.{" "}
            <strong className="font-medium">Check this employer</strong> reads the employer&apos;s own website and how old its address is.
          </p>
        </Section>

        <Section id="apply">
          <p>
            Each application has its resume, cover letter and email, which you can edit line by line, rewrite with AI, or refine in a chat
            beside them. A “~” beside a line means it reads as generic; a “!” means it says something your profile doesn&apos;t show.
          </p>
          <p>
            No posting yet? <To href="/documents">Documents</To> makes a resume and cover letter for a kind of role, such as “Programme
            officer, health”, and keeps them in a list. Paste a description if you have one and hunt writes toward what it asks for;
            without one, it leads with what in your profile suits the role and never invents a requirement. When you find the job,{" "}
            <strong className="font-medium">Use for an application</strong> makes it a Draft.
          </p>
          <p>
            <To href="/apply">To apply</To> holds the drafts you approved. <strong className="font-medium">Start applying</strong> goes
            through them one at a time: the posting&apos;s page, the PDFs, the answers you saved for forms to copy, then{" "}
            <strong className="font-medium">I applied</strong> once you&apos;ve sent it yourself.
          </p>
          <p>
            <strong className="font-medium">Your writing voice</strong> in <To href="/settings?section=documents">Settings → Documents</To>{" "}
            lets the AI write more like you: paste a letter you wrote yourself.
          </p>
        </Section>

        <Section id="track">
          <p>
            <To href="/applications">Applications</To> shows every application as a board, a list or a table. Change a status by dragging a
            card or with its menu. Each application&apos;s Notes tab has its whole journey: when you approved it, sent it, heard back and
            followed up.
          </p>
          <p>
            When an employer answers, press <strong className="font-medium">They replied</strong> on the application, or let hunt find the
            reply in your mailbox. Needs you on the dashboard lists what&apos;s waiting on you this week, such as a follow-up after a quiet
            spell.
          </p>
        </Section>

        <Section id="mail">
          <p>
            Connecting Google in <To href="/settings?section=google">Settings → Google</To> lets you send applications from your own Gmail
            address, see employers&apos; replies next to each application, and offer interview times from your calendar. It needs a Google
            OAuth client of your own; the page there walks you through making one in about 10 minutes. hunt asks before it sends anything.
          </p>
          <p>
            Without Google Cloud, connect your mailbox in <To href="/settings?section=mailbox">Settings → Mailbox</To>: Gmail, Yahoo, iCloud or
            most providers with an app password, or Outlook and Microsoft 365 with Microsoft&apos;s sign-in. hunt then sends from it when you
            press Send and finds replies in its inbox. It never changes, moves or marks your mail.
          </p>
        </Section>

        <Section id="phone">
          <p>
            hunt works in your phone&apos;s browser: the four places you use most are in the bar at the bottom, and Menu opens the rest. To
            reach hunt from your phone, it needs an address your phone can open, over HTTPS: the guide <em>docs/remote-access.md</em> shows
            three ways, Tailscale the simplest.
          </p>
          <p>
            Then install it: in Chrome, the menu and <strong className="font-medium">Add to Home screen</strong>; on an iPhone, Share and{" "}
            <strong className="font-medium">Add to Home Screen</strong>. Nothing of yours is saved on the phone.
          </p>
          <p>
            Once hunt can be reached from the internet, turn on{" "}
            <To href="/settings?section=signin">two-step sign-in</To>, so a stolen password isn&apos;t enough.
          </p>
        </Section>

        <Section id="words">
          <dl className="flex flex-col gap-3">
            {WORDS.map(([word, meaning]) => (
              <div key={word} className="flex flex-col gap-0.5">
                <dt className="font-medium text-ink">{word}</dt>
                <dd className="text-muted">{meaning}</dd>
              </div>
            ))}
          </dl>
        </Section>

        <Section id="privacy">
          <p>
            Everything you put in hunt stays on your server. It goes elsewhere only to the services you turn on: your AI provider when it
            writes, the job sources when you search, Google once you connect it. hunt sends no telemetry and has no account to sign up
            for. The project&apos;s PRIVACY.md lists every detail.
          </p>
          <p>
            Back up from <To href="/settings?section=data">Settings → Data and backups</To>. hunt also keeps nightly backups on the
            server.
          </p>
        </Section>

        <Section id="trouble">
          <ul className="flex list-disc flex-col gap-2 pl-5">
            <li>
              <strong className="font-medium">Something needs a look:</strong> the <To href="/settings">Settings overview</To> says what,
              with a button to fix it.
            </li>
            <li>
              <strong className="font-medium">The AI doesn&apos;t answer:</strong> test the connection in{" "}
              <To href="/settings?section=ai">Settings → AI provider</To>. hunt works without AI meanwhile.
            </li>
            <li>
              <strong className="font-medium">Google stopped working:</strong> press Test connection in{" "}
              <To href="/settings?section=google">Settings → Google</To>. If the app was left in Testing, Google stops the access after
              7 days: publish it, then connect again.
            </li>
            {commands && (
              <>
                <li>
                  <strong className="font-medium">Forgot your password:</strong> choose &ldquo;Forgot your password?&rdquo; on the sign-in page. hunt
                  puts a one-time code on the computer it runs on; enter it and choose a new password.
                </li>
                <li>
                  <strong className="font-medium">Anything else:</strong>{" "}
                  {commands.logs ? <code className="font-mono text-label break-all">{commands.logs}</code> : "the terminal hunt runs in"} shows what hunt is
                  doing, and README&apos;s Troubleshooting has the usual fixes.
                </li>
              </>
            )}
            {!commands && (
              <li>
                <strong className="font-medium">Anything else:</strong> README&apos;s Troubleshooting has the usual fixes. On this computer there&apos;s no
                password to forget: the desktop app signs you in.
              </li>
            )}
          </ul>
        </Section>
      </div>
    </>
  );
}

function Section({ id, children }: { id: (typeof HELP_SECTIONS)[number]["id"]; children: ReactNode }) {
  const title = HELP_SECTIONS.find((section) => section.id === id)!.title;
  return (
    <section id={id} aria-labelledby={`${id}-heading`} className="flex scroll-mt-24 flex-col gap-3 text-[15px] leading-relaxed text-document">
      <h2 id={`${id}-heading`} className="font-serif text-section text-ink">
        {title}
      </h2>
      {children}
    </section>
  );
}

function To({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} className="font-medium text-ink underline underline-offset-2">
      {children}
    </Link>
  );
}
