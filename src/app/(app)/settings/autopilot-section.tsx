"use client";

import Link from "next/link";
import { useState } from "react";

import { useTrackSave } from "@/components/save-tracker";
import { toastResult } from "@/components/toast";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Select } from "@/components/ui/select";
import { Toggle } from "@/components/ui/toggle";
import { saveAutopilotSettings } from "@/lib/autopilot/actions";
import type { AutopilotSettingsView } from "@/lib/autopilot/data";
import { COVERS, COVERS_LABELS, type Covers } from "@/lib/posting-coverage";
import { AUTOPILOT_MAX_PER_DAY, AUTOPILOT_UNDO_MINUTES } from "@/lib/settings";

const CAPS = Array.from({ length: AUTOPILOT_MAX_PER_DAY }, (_, index) => index + 1);
const listOf = (names: readonly string[]) => `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;

/**
 * hunt: autopilot, in Settings → Job agent. Off until the user turns it on, after an "I understand";
 * then it sends what they approve, within the limits set here.
 */
export function AutopilotSection({ initial }: { initial: AutopilotSettingsView }) {
  const track = useTrackSave();
  const [view, setView] = useState(initial);

  const change = (next: Partial<Pick<AutopilotSettingsView, "on" | "accepted" | "sites" | "privacy" | "dailyCap" | "covers" | "undoMinutes">>) => {
    const previous = view;
    setView({ ...view, ...next });
    void track(saveAutopilotSettings(next)).then((result) => {
      if (!toastResult(result).ok) setView(previous);
    });
  };

  return (
    <section aria-labelledby="autopilot" className="flex flex-col gap-3">
      <div className="flex flex-col gap-1.5">
        <h3 id="autopilot" className="font-serif text-[20px] leading-tight">
          Autopilot
        </h3>
        <p className="text-sm text-muted">
          When it&apos;s on, hunt sends the applications you approve for you. Each one waits a few minutes first, so you can stop it. It never signs in or
          makes accounts for you, never ticks “I&apos;m not a robot”, and never sends a posting that looks like a scam. When it can&apos;t finish, it leaves
          the application to you and says why.
        </p>
      </div>

      <Card padding="none" className="flex flex-col gap-4 px-7 py-5">
        {!view.on && (
          <Checkbox
            label="I understand: applications I approve go out without my last click"
            hint="You can stop each one while it waits, and turn autopilot off at any time. Applications you approved before turning it on are never sent by it."
            checked={view.accepted}
            onChange={(event) => change({ accepted: event.target.checked })}
          />
        )}
        <Toggle
          label="Let autopilot send my approved applications"
          description={
            view.on
              ? "On. It sends what you approve from now on, and drafts you let it send on To apply."
              : view.accepted
                ? "Off. Nothing is sent without your click."
                : "Off. Tick “I understand” above to turn it on."
          }
          checked={view.on}
          disabled={!view.on && !view.accepted}
          onCheckedChange={(on) => change({ on })}
        />
        <p className="text-meta text-muted">
          {view.sender ? (
            <>
              Emails go out from <span className="text-ink">{view.sender}</span>, with your PDFs.
            </>
          ) : (
            <>
              To send emails, connect{" "}
              <Link href="/settings?section=mailbox" className="font-medium text-ink underline underline-offset-2">
                your mailbox
              </Link>{" "}
              or{" "}
              <Link href="/settings?section=google" className="font-medium text-ink underline underline-offset-2">
                Gmail
              </Link>{" "}
              first.
            </>
          )}
        </p>
      </Card>

      <Card padding="none" className="grid gap-x-[18px] gap-y-5 px-7 py-[26px] sm:grid-cols-3">
        <Select label="Send at most" hint="A day, in your time zone." value={String(view.dailyCap)} onChange={(event) => change({ dailyCap: Number(event.target.value) })}>
          {CAPS.map((count) => (
            <option key={count} value={count}>
              {count} {count === 1 ? "application" : "applications"}
            </option>
          ))}
        </Select>
        <Select
          label="Only when my profile covers"
          hint="Of what the posting asks for. Anything below waits for you."
          value={view.covers}
          onChange={(event) => change({ covers: event.target.value as Covers })}
        >
          {COVERS.filter((value) => value !== "any").map((value) => (
            <option key={value} value={value}>
              {COVERS_LABELS[value]}
            </option>
          ))}
        </Select>
        <Select label="Wait before sending" hint="Time to stop it on To apply." value={String(view.undoMinutes)} onChange={(event) => change({ undoMinutes: Number(event.target.value) })}>
          {AUTOPILOT_UNDO_MINUTES.map((minutes) => (
            <option key={minutes} value={minutes}>
              {minutes === 60 ? "1 hour" : `${minutes} minutes`}
            </option>
          ))}
        </Select>
      </Card>

      <Card padding="none" className="flex flex-col gap-4 px-7 py-4">
        <Toggle
          label="Also fill in and submit forms on job sites"
          description={
            view.canFillForms
              ? `On ${listOf(view.siteNames)}, in a hidden window that's never signed in anywhere. It submits only a form it filled in completely that shows no “I'm not a robot” check; otherwise it leaves the form filled in for you to finish.`
              : `Only the desktop app, keeping your data on this computer, can do this. Here, autopilot sends emails only.`
          }
          checked={view.sites && view.canFillForms}
          disabled={!view.canFillForms}
          onCheckedChange={(sites) => change({ sites })}
        />
        <Toggle
          label="Tick the privacy-notice box for me"
          description="Many forms won't send until you tick a box saying you read the employer's privacy notice. Autopilot ticks that box only: never one for marketing, future jobs, messages or any other terms."
          checked={view.privacy && view.sites && view.canFillForms}
          disabled={!view.sites || !view.canFillForms}
          onCheckedChange={(privacy) => change({ privacy })}
        />
      </Card>
    </section>
  );
}
