"use client";

import { useState } from "react";

import { useTrackSave } from "@/components/save-tracker";
import { toastResult } from "@/components/toast";
import { Card } from "@/components/ui/card";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Select } from "@/components/ui/select";
import { Toggle } from "@/components/ui/toggle";
import { saveGoogleSettings } from "@/lib/google/actions";

// hunt: Settings → Mailbox's "Read replies" card. The same three settings as
// Settings → Google's: they apply to the inbox check whichever way mail
// comes in, so someone with a mailbox and no Google can change them too.

export type ReadingSettings = { gmailRead: boolean; gmailScope: "known" | "all"; gmailInterval: number };

const INTERVALS = [5, 10, 15, 30, 60];

export function ReadingReplies({ initial, onlyWhileOpen = false }: { initial: ReadingSettings; onlyWhileOpen?: boolean }) {
  const track = useTrackSave();
  const [settings, setSettings] = useState(initial);

  const change = (next: Partial<ReadingSettings>) => {
    const previous = settings;
    setSettings({ ...settings, ...next });
    void track(saveGoogleSettings(next)).then((result) => {
      if (!toastResult(result).ok) setSettings(previous);
    });
  };

  return (
    <Card padding="none" className="flex flex-col px-7 pt-1.5 pb-5">
      <Toggle
        className="py-4"
        label="Read replies"
        description="Check this mailbox for employers' replies, link them to applications and have the AI read them. Off, hunt only sends from it."
        checked={settings.gmailRead}
        onCheckedChange={(gmailRead) => change({ gmailRead })}
      />
      {settings.gmailRead && (
        <div className="flex flex-col gap-4 border-t border-line pt-4">
          <div className="flex flex-col gap-[7px]">
            <span id="mailbox-scope" className="text-label text-muted">
              Which mail
            </span>
            <SegmentedControl<"known" | "all">
              aria-labelledby="mailbox-scope"
              size="sm"
              options={[
                { value: "known", label: "Threads I started and company domains" },
                { value: "all", label: "Every new email" },
              ]}
              value={settings.gmailScope}
              onValueChange={(gmailScope) => change({ gmailScope })}
            />
            <p className="text-meta text-muted">
              {settings.gmailScope === "known"
                ? "Only mail that matches an application is kept and sent to the AI."
                : "Mail that doesn't match an application waits under Needs a look. With a hosted AI, it's sent to the provider to be read."}
            </p>
          </div>
          <Select label="Check every" className="w-40" value={settings.gmailInterval} onChange={(event) => change({ gmailInterval: Number(event.target.value) })}>
            {INTERVALS.map((minutes) => (
              <option key={minutes} value={minutes}>
                {minutes} minutes
              </option>
            ))}
          </Select>
          <p className="text-meta text-muted">
            These apply to Gmail too, when Google is connected.{onlyWhileOpen && " On this computer, hunt checks only while it's open; it catches up when you open it."}
          </p>
        </div>
      )}
    </Card>
  );
}
