import type { Metadata } from "next";
import Link from "next/link";

import { LegalPage, LegalSection } from "@/components/legal-page";
import { REPOSITORY_URL, UPSTREAM_URL } from "@/lib/releases";

export const metadata: Metadata = { title: "Terms" };

export default function TermsPage() {
  return (
    <LegalPage title="Terms" intro="By making an account on this copy of hunt, you agree to these.">
      <LegalSection title="What hunt does">
        <p>
          hunt looks for job postings, helps you write a resume and letter for each one, and keeps track of your applications. It does not
          employ anyone, place anyone or speak for any employer, and it cannot promise you an interview or a job.
        </p>
      </LegalSection>

      <LegalSection title="Check before you send">
        <ul>
          <li>AI can get things wrong. Read every document and make sure each line about you is true before you send it.</li>
          <li>Postings come from other sites and can be out of date, wrong or a scam. A warning, or the lack of one, is not proof.</li>
          <li>Never pay to apply for a job, and never send ID or bank details because a posting asks for them.</li>
        </ul>
      </LegalSection>

      <LegalSection title="Your account">
        <ul>
          <li>Use it for your own job search, with true information, and keep your password to yourself.</li>
          <li>You bring your own AI key. Its provider charges you, or limits you, under its own terms.</li>
          <li>Don&apos;t use hunt to break the law, get around another site&apos;s rules, or overload this server.</li>
          <li>The person who runs this copy may limit, turn off or remove an account that does, and may stop running the copy.</li>
        </ul>
      </LegalSection>

      <LegalSection title="Your content and your data">
        <p>
          What you enter stays yours. <Link href="/privacy" className="underline underline-offset-3">Privacy</Link> says what is kept and who
          receives it. Keep your own copy of anything you can&apos;t afford to lose.
        </p>
      </LegalSection>

      <LegalSection title="The software">
        <p>
          hunt is free software under the GNU Affero General Public License 3.0, and comes with no warranty. Its{" "}
          <a href={REPOSITORY_URL} target="_blank" rel="noopener noreferrer" className="underline underline-offset-3">
            source code
          </a>{" "}
          is public. It is built on{" "}
          <a href={UPSTREAM_URL} target="_blank" rel="noopener noreferrer" className="underline underline-offset-3">
            Dossier
          </a>
          .
        </p>
      </LegalSection>
    </LegalPage>
  );
}
