"use client";

import { Download, ExternalLink } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { useSafeTransition } from "@/hooks/use-safe-transition";

import { AutopilotLine } from "@/components/autopilot-line";
import { DownloadPdfButton } from "@/components/documents/download-pdf-button";
import { EmployerCheck } from "@/components/employer-check";
import { SafetyNotice } from "@/components/safety-notice";
import { toast, toastResult } from "@/components/toast";
import { Button, buttonClassName } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { AnswerItem } from "@/lib/answers";
import { attachedNames, mailtoHref, type EmailFiles, type EmailParts } from "@/lib/application-email";
import type { AppliedBefore } from "@/lib/applied-before";
import type { AutopilotState } from "@/lib/autopilot/data";
import type { ApplyHow } from "@/lib/apply-way";
import { copyText } from "@/lib/copy-text";
import type { Basics } from "@/lib/profile";
import type { EmployerFindings } from "@/lib/safety/employer";
import type { SafetyCheck } from "@/lib/safety/rules";

import { saveApplyWay, savePostingLink } from "./actions";
import { AppliedBeforeNotice, ApplyBy, CopyChip, FormQuestions, StillOpenNotice, type ApplyByDay } from "./apply-helpers";
import { MailAppSteps } from "./mail-app-steps";
import { SendWithGmail, type GmailSender } from "./send-with-gmail";
import { MarkAsSent } from "./status-control";

// Ready to send (hunt, C9): everything a Draft needs to go out, in one
// place, for the employer's own form or email: their page, the PDFs, and
// what forms ask for, a click to copy each. Nothing goes out without the
// user's click: an email only on "Send now" in its confirmation, a form only
// by the user on the employer's site. Mark as sent says the user did.

/** What application forms ask for most, in the order they ask, from the profile's basics. */
const FIELDS: readonly { key: keyof Basics; label: string }[] = [
  { key: "name", label: "Name" },
  { key: "email", label: "Email" },
  { key: "phone", label: "Phone" },
  { key: "city", label: "City" },
  { key: "country", label: "Country" },
  { key: "linkedin", label: "LinkedIn" },
  { key: "website", label: "Website" },
  { key: "headline", label: "Headline" },
  { key: "summary", label: "Summary" },
];

export function ReadyToSend({
  applicationId,
  postingUrl,
  apply,
  basics,
  hasResume,
  hasLetter,
  onCopyLetter,
  safety,
  employer = null,
  inSession = false,
  company = "",
  deadline,
  answers = [],
  before = [],
  aiReady = false,
  email = null,
  files = { resume: null, letter: null },
  sender = null,
  onEmailSent,
  autopilot = null,
}: {
  applicationId: string;
  /** The saved link to the posting, or "". */
  postingUrl: string;
  /** hunt: how the posting asks for applications, so the first step is the right one (apply-way.ts); unknown when left out. */
  apply?: ApplyHow;
  basics: Basics;
  hasResume: boolean;
  hasLetter: boolean;
  onCopyLetter: () => Promise<void>;
  /** What the safety check found in the posting; null when there's no posting text to check. */
  safety: SafetyCheck | null;
  /** The employer to look up, with what was found in the last month; null when there's no posting text. */
  employer?: { company: string; description: string; found: EmployerFindings | null } | null;
  /** In the apply session (/apply): the session has its own title and its own "I applied", so only the steps show. */
  inSession?: boolean;
  /** The employer's name, for "You applied to … before". */
  company?: string;
  /** The day to apply by, which can be set right here; left out where it isn't shown. */
  deadline?: ApplyByDay;
  /** The saved answers for forms (Profile → Answers for forms), each a click to copy. */
  answers?: readonly AnswerItem[];
  /** What was already sent to the same company, newest first. */
  before?: readonly AppliedBefore[];
  /** With AI, a form's own questions can be pasted for draft answers. */
  aiReady?: boolean;
  /** In the session: the email written on the Email tab, to send right here; null before it's written. */
  email?: EmailParts | null;
  /** In the session: the PDFs' file names, which a sent email attaches. */
  files?: EmailFiles;
  /** In the session: who the email goes out from when a mailbox or Gmail can send; null when only the mail app can. */
  sender?: GmailSender | null;
  /** In the session: the email went out on the user's "Send now". */
  onEmailSent?: () => void;
  /** hunt: where it stands with autopilot, on the application's page; null when autopilot has nothing of it. */
  autopilot?: AutopilotState | null;
}) {
  const [copied, setCopied] = useState<string | null>(null);
  // The way the user chose here shows at once; the server's answer follows when the page is read again.
  const [chosen, setChosen] = useState<"EMAIL" | "SITE" | null>(null);
  const base: ApplyHow = apply ?? { way: "UNKNOWN", email: "", url: postingUrl, said: false };
  const how: ApplyHow = chosen ? { ...base, way: chosen, said: true } : base;
  const byEmail = how.way === "EMAIL";
  const fields = FIELDS.flatMap(({ key, label }) => {
    const value = basics[key];
    return typeof value === "string" && value.trim() ? [{ key, label, value: value.trim() }] : [];
  });

  const copy = async (key: string, label: string, value: string) => {
    if (!(await copyText(value))) return toast(`${label} didn't copy. Select it and copy it yourself.`);
    setCopied(key);
    window.setTimeout(() => setCopied((current) => (current === key ? null : current)), 1500);
  };

  return (
    <section
      aria-labelledby={inSession ? undefined : "ready-to-send"}
      aria-label={inSession ? "What you need to apply" : undefined}
      className={inSession ? "flex flex-col gap-3.5" : "mb-5 flex flex-col gap-3.5 rounded-card border border-line-card bg-card px-4 py-4"}
    >
      {!inSession && (
        <div className="flex flex-col gap-0.5">
          <h2 id="ready-to-send" className="text-[15px] font-medium text-ink">
            Ready to send
          </h2>
          <p className="text-meta text-muted">
            {byEmail ? "This posting asks for an email. Send it with these." : "Apply on the employer's page with these."}
            {autopilot ? "" : " hunt never sends anything for you."}
          </p>
        </div>
      )}
      {!inSession && autopilot && <AutopilotLine applicationId={applicationId} state={autopilot} />}

      {/* Before anything goes out: what to look at first, when there's something. */}
      {inSession && <StillOpenNotice applicationId={applicationId} hasLink={Boolean(postingUrl)} />}
      <AppliedBeforeNotice company={company} before={before} />
      {safety && safety.flags.some((flag) => flag.level !== "good") && <SafetyNotice check={safety} />}
      {employer && <EmployerCheck company={employer.company} url={postingUrl} description={employer.description} initial={employer.found} />}

      <ol className="flex flex-col gap-3.5 text-sm">
        <Step n={1} title={byEmail ? "Send it by email" : "Open where to apply"}>
          {byEmail && inSession ? (
            <SessionEmail
              applicationId={applicationId}
              address={how.email}
              email={email}
              files={files}
              sender={sender}
              onSent={onEmailSent}
              copy={copy}
              copied={copied}
            />
          ) : byEmail ? (
            <EmailWay applicationId={applicationId} email={how.email} copy={(value) => copy("address", "The address", value)} copied={copied === "address"} />
          ) : (
            <>
              {/* The employer's own page, when the job source gave one apart from the listing. */}
              {how.url && how.url !== postingUrl && <ApplicationPageLink url={how.url} />}
              <PostingLink applicationId={applicationId} initial={postingUrl} listing={Boolean(how.url && how.url !== postingUrl)} />
              {how.way === "UNKNOWN" && how.email && (
                <p className="text-meta text-muted">
                  The posting also gives an address, <span className="text-ink">{how.email}</span>, if you&apos;d rather send an email.{" "}
                  <Link href={`/applications/${applicationId}?tab=email`} className="underline underline-offset-2 hover:text-ink">
                    Open the Email tab
                  </Link>
                </p>
              )}
              <SiteTips email={basics.email?.trim() ?? ""} />
            </>
          )}
          <WayChoice applicationId={applicationId} way={how.way} said={how.said} onChosen={setChosen} />
          {deadline && <ApplyBy applicationId={applicationId} deadline={deadline} />}
        </Step>

        {(hasResume || hasLetter) && (
          <Step n={2} title="Attach your documents">
            <div className="flex flex-wrap gap-2">
              {hasResume && (
                <DownloadPdfButton variant="secondary" size="sm" href={`/api/pdf?doc=resume&application=${applicationId}`} progress="Rendering your resume as a PDF…">
                  <Download size={14} aria-hidden="true" /> Resume PDF
                </DownloadPdfButton>
              )}
              {hasLetter && (
                <DownloadPdfButton variant="secondary" size="sm" href={`/api/pdf?doc=letter&application=${applicationId}`} progress="Rendering your cover letter as a PDF…">
                  <Download size={14} aria-hidden="true" /> Cover letter PDF
                </DownloadPdfButton>
              )}
            </div>
            <p className="text-meta text-muted">{downloadHint(byEmail, inSession && Boolean(sender?.from))}</p>
          </Step>
        )}

        <Step n={hasResume || hasLetter ? 3 : 2} title={byEmail ? "If they have a form too" : "Fill in the form"}>
          {fields.length > 0 && (
            <p className="text-meta text-muted">Press a button to copy that detail, then paste it into the form&apos;s box: Ctrl+V on a computer, or press and hold on a phone.</p>
          )}
          <ul aria-label="Copy into the form" className="flex flex-wrap gap-1.5">
            {fields.length > 1 && (
              <li>
                <CopyChip
                  label="All my details"
                  title="Each detail on its own line, to paste where a form has one big box, or to keep beside you"
                  done={copied === "all"}
                  onClick={() => void copy("all", "Your details", fields.map(({ label, value }) => `${label}: ${value}`).join("\n"))}
                />
              </li>
            )}
            {fields.map(({ key, label, value }) => (
              <li key={key}>
                <CopyChip label={label} title={value} done={copied === key} onClick={() => void copy(key, label, value)} />
              </li>
            ))}
            {hasLetter && (
              <li>
                <CopyChip
                  label="Cover letter"
                  title="The letter's text, from the greeting to your name"
                  done={copied === "letter"}
                  onClick={() =>
                    void onCopyLetter().then(() => {
                      setCopied("letter");
                      window.setTimeout(() => setCopied((current) => (current === "letter" ? null : current)), 1500);
                    })
                  }
                />
              </li>
            )}
          </ul>
          {fields.length === 0 && <p className="text-meta text-muted">Fill in your basics on the Profile page to copy them from here.</p>}
          {/* What forms ask every time, written once on the Profile page. */}
          {answers.length > 0 ? (
            <ul aria-label="Copy a saved answer" className="flex flex-wrap gap-1.5">
              {answers.map((entry) => (
                <li key={entry.id} className="max-w-full">
                  <CopyChip label={entry.question} title={entry.answer} done={copied === `answer:${entry.id}`} onClick={() => void copy(`answer:${entry.id}`, entry.question, entry.answer)} />
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-meta text-muted">
              Forms ask for your salary expectation or notice period every time.{" "}
              <Link href="/profile?section=answers" className="underline underline-offset-2 hover:text-ink">
                Save your answers once
              </Link>{" "}
              to copy them from here.
            </p>
          )}
          {aiReady && <FormQuestions applicationId={applicationId} />}
        </Step>

        {!inSession && (
          <Step n={hasResume || hasLetter ? 4 : 3} title="Sent it? Say so">
            <div className="self-start">
              <MarkAsSent id={applicationId} warning={safety?.verdict === "scam"} way={how.way} />
            </div>
          </Step>
        )}
      </ol>
    </section>
  );
}

/** Where the downloaded PDFs go, and what to do with them. */
function downloadHint(byEmail: boolean, sendsFromHere: boolean): string {
  if (!byEmail) {
    return "They save to your Downloads folder. On their site, choose the resume where the form asks for a resume or CV, and the letter where it asks for a cover letter, or paste the letter's text with the button below.";
  }
  if (sendsFromHere) return "Sending from here attaches them by itself. For your mail app, download them first: they save to your Downloads folder.";
  return "Download them, they save to your Downloads folder, then attach them to the email.";
}

/** The application's Email tab, in a new tab so the session keeps its place. */
function EmailTabLink({ applicationId, children }: { applicationId: string; children: string }) {
  return (
    <a href={`/applications/${applicationId}?tab=email`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 self-start text-link underline-offset-2 hover:underline">
      {children} <ExternalLink size={13} aria-hidden="true" />
      <span className="sr-only"> (opens in a new tab)</span>
    </a>
  );
}

/**
 * Step 1 in the session when the posting asks for an email: the email itself,
 * to send from the connected mailbox (after its confirmation) or from the
 * user's own mail app, so the session never has to be left for it. Before
 * it's written, the Email tab opens in a new tab, which keeps the session.
 */
function SessionEmail({
  applicationId,
  address,
  email,
  files,
  sender,
  onSent,
  copy,
  copied,
}: {
  applicationId: string;
  /** The address the posting gives, or "". */
  address: string;
  email: EmailParts | null;
  files: EmailFiles;
  sender: GmailSender | null;
  onSent?: () => void;
  copy: (key: string, label: string, value: string) => Promise<void>;
  copied: string | null;
}) {
  if (!email) {
    return (
      <div className="flex flex-col gap-1.5">
        {address && (
          <p className="text-ink">
            Send your application to <strong className="font-medium">{address}</strong>
          </p>
        )}
        <p className="text-meta text-muted">The email isn&apos;t written yet. Write it on the application&apos;s Email tab: it opens in a new tab, so you keep your place here.</p>
        <EmailTabLink applicationId={applicationId}>Write the email</EmailTabLink>
      </div>
    );
  }
  // Only the address on the email is sent to; the posting's is offered for the mail app and to copy.
  const to = email.to.trim();
  const shown = to || address;
  const attachments = attachedNames(files);
  return (
    <div className="flex flex-col gap-2">
      <dl className="grid grid-cols-[auto_1fr] items-baseline gap-x-3 gap-y-1">
        <dt className="text-meta text-muted">To</dt>
        <dd className="flex flex-wrap items-center gap-2 [overflow-wrap:anywhere]">
          {to || (
            <span className="text-meta text-muted">
              {address ? <>Not on the email yet. The posting gives <span className="text-ink">{address}</span>: add it on the Email tab.</> : "No address yet: add one on the Email tab."}
            </span>
          )}
          {shown && <CopyChip label="Address" title={shown} done={copied === "address"} onClick={() => void copy("address", "The address", shown)} />}
        </dd>
        <dt className="text-meta text-muted">Subject</dt>
        <dd className="flex flex-wrap items-center gap-2 [overflow-wrap:anywhere]">
          {email.subject}
          {email.subject && <CopyChip label="Subject" title={email.subject} done={copied === "subject"} onClick={() => void copy("subject", "The subject", email.subject)} />}
        </dd>
      </dl>
      <div aria-label="The email's message" className="max-h-40 overflow-y-auto rounded-control border border-line bg-canvas px-3 py-2 text-meta break-words whitespace-pre-wrap text-ink">
        {email.body}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {sender?.from && (
          <SendWithGmail applicationId={applicationId} sender={sender} to={to} subject={email.subject} attachments={attachments} sentBefore={false} onSent={onSent} undoable={false} />
        )}
        <CopyChip label="Message" title="The email's text, to paste into your mail app" done={copied === "body"} onClick={() => void copy("body", "The message", email.body)} />
        <a href={mailtoHref({ ...email, to: shown })} className={buttonClassName("secondary", "sm")}>
          Open in mail app
        </a>
      </div>
      {sender?.from ? (
        <p className="text-meta text-muted">“Send” shows what goes out and asks once more. It attaches your PDFs itself and moves this application to Sent.</p>
      ) : (
        <>
          <MailAppSteps hasFiles={attachments.length > 0} done="I applied" />
          <p className="text-meta text-muted">
            To send straight from hunt next time, with the PDFs attached for you,{" "}
            <a href="/settings?section=mailbox" target="_blank" rel="noopener noreferrer" className="underline underline-offset-2 hover:text-ink">
              connect your mailbox in Settings
            </a>
            .
          </p>
        </>
      )}
      <EmailTabLink applicationId={applicationId}>Change the email</EmailTabLink>
    </div>
  );
}

/** What a non-technical person meets on an employer's site: an account, the upload, a robot check, the confirmation. */
function SiteTips({ email }: { email: string }) {
  return (
    <div className="text-meta text-muted">
      <p className="text-ink">What to expect on their site</p>
      <ul aria-label="What to expect on their site" className="mt-1 ml-4 flex list-disc flex-col gap-0.5">
        <li>
          Some sites ask you to make an account first. Use {email ? <span className="text-ink">{email}</span> : "your usual email address"} and a password you&apos;ll remember: your browser can save it for you.
        </li>
        <li>Upload your resume where it asks for a resume or CV. Some sites then fill in parts of the form from it: check what they filled.</li>
        <li>A box like “I&apos;m not a robot” is for you to tick yourself.</li>
        <li>After you submit, look for a confirmation page or email: that&apos;s your proof it arrived. Then come back here and say so.</li>
      </ul>
    </div>
  );
}

/** Step 1 when the posting asks for an email: who to send it to, and the Email tab, where it's written. hunt sends nothing. */
function EmailWay({ applicationId, email, copy, copied }: { applicationId: string; email: string; copy: (value: string) => Promise<void>; copied: boolean }) {
  return (
    <div className="flex flex-col gap-1.5">
      {email ? (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-ink">
            Send your application to <strong className="font-medium">{email}</strong>
          </span>
          <CopyChip label="Address" title={email} done={copied} onClick={() => void copy(email)} />
        </div>
      ) : (
        <p className="text-meta text-muted">The posting says to email it but doesn&apos;t give an address we could read. Add one on the Email tab.</p>
      )}
      <Link href={`/applications/${applicationId}?tab=email`} className="self-start text-link underline-offset-2 hover:underline">
        Write the email, with your PDFs
      </Link>
    </div>
  );
}

/** The employer's own page to apply on, which a job source gave apart from the listing. */
function ApplicationPageLink({ url }: { url: string }) {
  return (
    <a href={url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 self-start text-link underline-offset-2 hover:underline">
      Open the application page on {siteOf(url)} <ExternalLink size={13} aria-hidden="true" />
      <span className="sr-only"> (opens in a new tab)</span>
    </a>
  );
}

/** "They ask for: Email · Their site": what the posting asks for, which the user can say when hunt guessed wrong or couldn't tell. */
function WayChoice({ applicationId, way, said, onChosen }: { applicationId: string; way: ApplyHow["way"]; said: boolean; onChosen: (way: "EMAIL" | "SITE") => void }) {
  const [pending, startTransition] = useSafeTransition();
  const choose = (next: "EMAIL" | "SITE") =>
    startTransition(async () => {
      if (next === way && said) return;
      const result = toastResult(await saveApplyWay({ id: applicationId, way: next }));
      if (result.ok) onChosen(next);
    });
  const button = (value: "EMAIL" | "SITE", label: string) => (
    <button
      type="button"
      aria-pressed={way === value}
      aria-disabled={pending || undefined}
      onClick={() => !pending && choose(value)}
      className={`rounded-full border px-2.5 py-0.5 text-meta ${way === value ? "border-ink bg-track text-ink" : "border-line text-muted hover:text-ink"}`}
    >
      {label}
    </button>
  );
  return (
    <div className="flex flex-wrap items-center gap-1.5 text-meta text-muted">
      <span>{way === "UNKNOWN" ? "How do they want it?" : said ? "They ask for:" : "Looks like they ask for:"}</span>
      {button("EMAIL", "An email")}
      {button("SITE", "Their site")}
    </div>
  );
}

/** The site a link goes to, without "www.": "himalayas.app". */
function siteOf(url: string): string {
  try {
    return new URL(url).host.replace(/^www\./, "");
  } catch {
    return url;
  }
}

/** Step 1: the link to apply at, which can be added or changed here when the source gave none (hunt). */
function PostingLink({ applicationId, initial, listing = false }: { applicationId: string; initial: string; listing?: boolean }) {
  const [url, setUrl] = useState(initial);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(initial);
  const [pending, startTransition] = useSafeTransition();

  const save = () =>
    startTransition(async () => {
      const result = toastResult(await savePostingLink({ id: applicationId, url: draft }));
      if (!result.ok) return;
      setUrl(result.data.url);
      setDraft(result.data.url);
      setEditing(false);
    });

  if (url && !editing)
    return (
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <a href={url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 text-link underline-offset-2 hover:underline">
          {listing ? "See the listing" : "Open the posting"} on {siteOf(url)} <ExternalLink size={13} aria-hidden="true" />
          <span className="sr-only"> (opens in a new tab)</span>
        </a>
        <button type="button" className="min-h-6 text-meta text-muted underline-offset-2 hover:text-ink hover:underline" onClick={() => setEditing(true)}>
          Change link
        </button>
      </div>
    );
  return (
    <form
      className="flex flex-col gap-1.5"
      onSubmit={(event) => {
        event.preventDefault();
        if (!pending) save();
      }}
    >
      {!url && <p className="text-meta text-muted">No link saved yet. Paste where to apply, so it&apos;s one click next time.</p>}
      <div className="flex gap-2">
        <Input aria-label="Link to the posting" placeholder="careers.example.com/jobs/123" value={draft} onChange={(event) => setDraft(event.target.value)} className="min-w-0 flex-1" />
        <Button type="submit" variant="secondary" size="sm" aria-disabled={pending || undefined}>
          Save link
        </Button>
        {url && (
          <Button type="button" variant="text" size="sm" onClick={() => (setDraft(url), setEditing(false))}>
            Cancel
          </Button>
        )}
      </div>
    </form>
  );
}

function Step({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <li className="flex gap-3">
      <span aria-hidden="true" className="mt-px flex size-5 shrink-0 items-center justify-center rounded-full bg-track text-[11px] font-medium text-muted">
        {n}
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <p className="font-medium text-ink">{title}</p>
        {children}
      </div>
    </li>
  );
}
