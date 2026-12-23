"use client";

import { useState, type ReactNode } from "react";

import { Card } from "@/components/ui/card";

import { ImapForm } from "../../(app)/settings/mailbox-section";
import { ChoiceCards } from "./choice-cards";

type Way = "app" | "mailbox" | "google";

const WAYS: readonly { value: Way; name: string; description: string; tag: string }[] = [
  {
    value: "app",
    name: "Just my mail app",
    description: "Nothing to set up. hunt writes each email; you open it in your usual mail app, attach the PDFs and press Send there.",
    tag: "No setup",
  },
  {
    value: "mailbox",
    name: "Connect my mailbox",
    description: "Gmail, Yahoo, iCloud and most others, with an app password. hunt sends with your PDFs attached when you press Send, and finds employers' replies.",
    tag: "About 5 minutes",
  },
  {
    value: "google",
    name: "Gmail and Calendar, through Google Cloud",
    description: "Everything the mailbox does, and offers interview times from your calendar. Takes a few pages in Google Cloud, once.",
    tag: "About 10 minutes",
  },
];

/** hunt: the guide's Email step: the mail app, a mailbox with an app password, or Google Cloud for Gmail and Calendar. */
export function EmailStep({
  connected,
  google,
}: {
  /** What already sends: the mailbox's or Google's address, and which. */
  connected: { via: "mailbox" | "google"; email: string } | null;
  /** The Google Cloud steps, shown when that way is picked. */
  google: ReactNode;
}) {
  const [way, setWay] = useState<Way | null>(connected?.via ?? null);
  return (
    <div className="flex flex-col gap-6">
      {connected && (
        <Card className="text-sm">
          Applications send from <strong className="font-medium">{connected.email}</strong> when you press Send. Change it any time in Settings →{" "}
          {connected.via === "google" ? "Google" : "Mailbox"}.
        </Card>
      )}
      <ChoiceCards label="How to send applications by email" options={WAYS} value={way} onChange={setWay} />
      {way === "app" && (
        <Card className="flex flex-col gap-2 text-sm">
          <p>That&apos;s all: nothing to set up.</p>
          <p className="text-muted">
            On each application&apos;s Email tab, <strong className="font-medium text-ink">Open in mail app</strong> starts the email in your usual
            mail app. Attach your PDFs (they download to your Downloads folder), press Send there, then come back and say you sent it. You can
            connect a mailbox later in Settings → Mailbox.
          </p>
        </Card>
      )}
      {way === "mailbox" && !connected && (
        <div className="flex flex-col gap-3">
          <p className="text-sm text-muted">
            Pick your provider: hunt fills in its servers. Use an app password, a separate password for hunt alone that you make in your mail
            account&apos;s security settings, not your usual one. Outlook or Microsoft 365? Those connect in Settings → Mailbox instead.
          </p>
          <ImapForm mailbox={null} />
        </div>
      )}
      {way === "google" && google}
    </div>
  );
}
