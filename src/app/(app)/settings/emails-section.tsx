"use client";

import { useState } from "react";

import { useTrackSave } from "@/components/save-tracker";
import { toast } from "@/components/toast";
import { Card } from "@/components/ui/card";
import { Toggle } from "@/components/ui/toggle";

import { updateSettings } from "./actions";
import { SettingsSectionIntro } from "./settings-screen";

/** Settings → Emails from hunt. */
export function EmailsSection({ email, on, sends }: { email: string; on: boolean; /** Whether this copy has a mail account to send from. */ sends: boolean }) {
  const track = useTrackSave();
  const [checked, setChecked] = useState(on);

  const change = (next: boolean) => {
    setChecked(next);
    void track(updateSettings({ emailNotices: next })).then((result) => {
      if (!result.ok) {
        setChecked(!next);
        toast(result.error);
      }
    });
  };

  return (
    <>
      <SettingsSectionIntro title="Emails from hunt">
        {sends ? `Sent to ${email}. A link to choose a new password is sent whenever you ask for one.` : "This copy of hunt has no mail account, so it sends nothing."}
      </SettingsSectionIntro>
      <Card>
        <Toggle
          label="Tell me about new jobs and follow-ups"
          description="When the daily search finds jobs that match, and when an application has had no news for a while."
          checked={checked}
          onCheckedChange={change}
        />
      </Card>
    </>
  );
}
