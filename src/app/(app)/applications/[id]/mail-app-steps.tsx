/**
 * hunt: what to do after "Open in mail app", in numbered steps. A mail app
 * can't take attachments from a link, so the PDFs are attached by hand, and
 * hunt can't see the mail app's Send, so the user says so afterwards.
 */
export function MailAppSteps({ hasFiles, done = "Mark as sent" }: { hasFiles: boolean; /** The button that records it, as it's named where these steps show. */ done?: string }) {
  return (
    <ol aria-label="Sending it from your mail app" className="ml-4 flex list-decimal flex-col gap-0.5 text-meta text-muted marker:text-muted">
      <li>“Open in mail app” starts a new email with this text in your usual mail app.</li>
      {hasFiles && <li>Attach your PDFs to it: download them here first, they save to your Downloads folder.</li>}
      <li>Check it, then press Send in your mail app.</li>
      <li>Come back and press “{done}”, so hunt keeps track.</li>
    </ol>
  );
}
