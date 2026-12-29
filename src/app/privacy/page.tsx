import type { Metadata } from "next";

import { LegalPage, LegalSection } from "@/components/legal-page";

export const metadata: Metadata = { title: "Privacy" };

/** What this copy keeps about a person, who else receives any of it, and how to remove it. PRIVACY.md says the same at length. */
export default function PrivacyPage() {
  return (
    <LegalPage title="Privacy" intro="What this copy of hunt keeps about you, who else receives any of it, and how to remove it.">
      <LegalSection title="Who holds your data">
        <p>
          The person or organisation that runs this copy of hunt. Ask them, or whoever gave you your invite code, about anything here. The makers
          of hunt receive nothing: hunt has no tracking, no advertising and no usage reports.
        </p>
      </LegalSection>

      <LegalSection title="What is kept">
        <ul>
          <li>Your account: your email, your password as a one-way hash, and two-step sign-in if you turn it on.</li>
          <li>Your profile, with the contact details, photo and references you put in it, and your saved answers for forms.</li>
          <li>Your applications: the posting, your resume, letter and email with their earlier versions, your notes, chat and what happened since.</li>
          <li>The jobs found for you, their scores, your searches, the companies you hid, and what was found when you checked an employer.</li>
          <li>Your AI key, encrypted.</li>
          <li>For a short time: what each AI task read and wrote (24 hours unless you change it), zips you download, and failed sign-ins with their internet address.</li>
        </ul>
        <p>
          The person who runs this copy can see your email, when you were last here and how many applications you track. Because they run the
          server, they are also able to read what is stored on it. Don&apos;t put ID, passport or bank numbers in hunt.
        </p>
      </LegalSection>

      <LegalSection title="Who else receives some of it">
        <ul>
          <li>
            <strong>The AI provider whose key you added.</strong> When you ask hunt to read a posting, score it, or write or rewrite something,
            or when your daily search does it for you, your profile and the posting are sent to that provider under your own account. Your email,
            phone, address and references are left out, except when you import a resume, when the whole file is sent. What the provider does with
            it is set by its terms, and it may be processed outside your country.
          </li>
          <li>
            <strong>Job sources.</strong> They receive what you search for, such as words and a place. Nothing from your profile.
          </li>
          <li>
            <strong>Employers&apos; and posting websites.</strong> When hunt reads a posting, checks whether it is still open or checks an
            employer, the site gets an ordinary page request from this server, with nothing about you. Checking an employer also looks up when its
            web address was registered.
          </li>
          <li>
            <strong>The email service of this copy.</strong> If it sends email, password links and notices about new jobs and follow-ups pass
            through it. You can turn the notices off in Settings.
          </li>
          <li>
            <strong>Sites you open yourself,</strong> such as a search on a local job board, get your browser as on any visit.
          </li>
        </ul>
        <p>hunt sends no application for you. You send each one yourself, from your own email or on the employer&apos;s site.</p>
      </LegalSection>

      <LegalSection title="Cookies">
        <p>
          Only hunt&apos;s own: to keep you signed in (24 hours, or 30 days if you ask), to recognise a browser you signed in from before, and to
          remember your time zone and how you like the screen. None follow you to other sites.
        </p>
      </LegalSection>

      <LegalSection title="Your choices">
        <ul>
          <li>See and change everything in the app, and take a copy of it in Settings → Your data.</li>
          <li>Delete a single application, or everything you entered, at any time.</li>
          <li>
            Delete your account in Settings → Your data. What you entered goes with it. Database copies kept by the person who runs this copy, and
            what an AI provider already received, are outside hunt&apos;s reach.
          </li>
        </ul>
      </LegalSection>
    </LegalPage>
  );
}
