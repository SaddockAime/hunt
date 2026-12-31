import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";

import { PageHeader } from "@/components/page-header";

export const metadata: Metadata = { title: "Help" };

/** The page's parts, in order; each has an id to link to, e.g. /help#words. */
const HELP_SECTIONS = [
  { id: "start", title: "Your first week with hunt" },
  { id: "find", title: "Finding jobs" },
  { id: "apply", title: "Applying" },
  { id: "track", title: "Keeping track" },
  { id: "phone", title: "On your phone" },
  { id: "words", title: "Words hunt uses" },
  { id: "privacy", title: "Your data" },
  { id: "trouble", title: "When something doesn't work" },
] as const;

const WORDS: readonly [string, string][] = [
  ["Score", "How well a posting fits your profile, out of 100, with its reasons. Without an AI key hunt matches the words itself; your AI scores more sharply."],
  ["Coverage", "How many of a posting's requirements your profile shows, such as “5 of 7 covered”. The ring next to a posting draws it."],
  ["Daily search", "Runs your saved searches once a day, scores what's new, and can prepare drafts for the best. It never applies: you look at what it found."],
  ["Best finds", "The daily search's postings that cover enough of their requirements, best first. Quick review goes through them one at a time."],
  ["Draft", "An application that isn't sent yet: its resume, cover letter and email, which you can read and change."],
  ["Job site", "A site hunt searches for you, such as ReliefWeb or Himalayas. Each posting says where it came from."],
  ["Ready to send", "Under Applications: the drafts you approved that have their documents. Start applying goes through them one at a time."],
  ["I applied", "What you press once you've sent an application yourself. hunt records it; it never sends or submits one for you."],
  ["Scam check", "Signs of a fake job in a posting's wording, such as a fee to apply or contact only over WhatsApp. It can miss one, and can warn about a real job."],
  ["Reads as generic", "A line in a letter that sounds like stock wording or machine writing. It's marked “~” in the document, with a plainer way to say it."],
  ["Base resume", "Your resume before it's tailored to a posting. Each application starts from it."],
];

/**
 * hunt: Help. What each part of hunt does, in plain words, the first steps,
 * and the words it uses. Home's Get started list links here; everything also
 * works without reading it.
 */
export default function HelpPage() {
  return (
    <>
      <PageHeader title="Help" description="What each part of hunt does, in plain words. hunt never sends an application: you do." />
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
              you want to work: scoring and the daily search wait for them.
            </li>
            <li>
              <To href="/jobs">Search in Jobs</To>, save the postings you like, and turn on{" "}
              <strong className="font-medium">Look for me every day</strong> to have hunt search for you.
            </li>
            <li>
              Make your first application: paste a posting in <To href="/new">New application</To>. With your AI key, hunt writes a
              tailored resume and letter; without, it starts from your base resume and your letter template.
            </li>
            <li>
              Read it, change what you like, approve it, and send it yourself from <To href="/apply">Ready to send</To>.
            </li>
            <li>
              <To href="/settings?section=data">Export your data</To> and keep the file somewhere safe.
            </li>
          </ol>
          <p>The dashboard&apos;s Get started list ticks these off as you go.</p>
        </Section>

        <Section id="find">
          <p>
            On <To href="/jobs">Jobs</To>, type what you&apos;re looking for in your own words, such as “accountant in Kigali” or
            “remote customer service”. hunt searches all its job sites at once and shows each job once, even when several list it.
            Each posting gets a score and a scam check. Below the search are links to local job sites hunt
            doesn&apos;t search itself: paste a job you find there into <To href="/new">New application</To>.
          </p>
          <p>
            The <To href="/agent">daily search</To> runs your saved searches once a day (07:00 unless you choose another hour), scores what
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
            <To href="/apply">Ready to send</To> holds the drafts you approved. <strong className="font-medium">Start applying</strong> goes
            through them one at a time. Each posting asks for one of two things, and hunt shows the steps for it:
          </p>
          <ul className="ml-5 flex list-disc flex-col gap-1.5">
            <li>
              <strong className="font-medium">An email.</strong> The email is written for you, to the address in the posting.{" "}
              <strong className="font-medium">Open in mail app</strong> starts it in your usual mail app: attach your PDFs (they
              download to your Downloads folder), press Send there, then come back and press{" "}
              <strong className="font-medium">I applied</strong>.
            </li>
            <li>
              <strong className="font-medium">A form on the employer&apos;s own site.</strong> Open their page, download your PDFs, and copy
              your details into the form with one click each (or all at once). Some sites ask you to make an account first: use your usual
              email and a password your browser can save. Upload the resume where it asks for a resume or CV, tick any “I&apos;m not a robot”
              box yourself, and press their Submit. Then come back and press <strong className="font-medium">I applied</strong>.
            </li>
          </ul>
          <p>
            Not sure which way a posting wants? Pick <strong className="font-medium">An email</strong> or{" "}
            <strong className="font-medium">Their site</strong> beside the first step: hunt shows the steps for that way.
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
            When an employer answers, press <strong className="font-medium">They replied</strong> on the application. Needs you on Home lists what&apos;s waiting on you this week, such as a follow-up after a quiet
            spell.
          </p>
        </Section>

        <Section id="phone">
          <p>
            hunt works in your phone&apos;s browser: the four places you use most are in the bar at the bottom, and Menu opens the rest.
          </p>
          <p>
            Then install it: in Chrome, the menu and <strong className="font-medium">Add to Home screen</strong>; on an iPhone, Share and{" "}
            <strong className="font-medium">Add to Home Screen</strong>. Nothing of yours is saved on the phone.
          </p>
          <p>
            Turn on <To href="/settings?section=signin">two-step sign-in</To>, so a stolen password isn&apos;t enough.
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
            Everything you put in hunt is kept on the server it runs on, in your own account. It goes elsewhere only to your AI provider
            when it writes, and to the job sources when you search. hunt sends no telemetry. The <Link href="/privacy" className="underline underline-offset-2">privacy page</Link> lists every detail.
          </p>
          <p>
            Export everything, or delete your account, in <To href="/settings?section=data">Settings → Your data</To>.
          </p>
        </Section>

        <Section id="trouble">
          <ul className="flex list-disc flex-col gap-2 pl-5">
            <li>
              <strong className="font-medium">The AI doesn&apos;t answer:</strong> test the connection in{" "}
              <To href="/settings?section=ai">Settings → AI key</To>. hunt works without AI meanwhile.
            </li>
            <li>
              <strong className="font-medium">Forgot your password:</strong> choose &ldquo;Forgot your password?&rdquo; on the sign-in page, and
              hunt emails you a link. If none arrives, ask whoever runs this copy of hunt.
            </li>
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
