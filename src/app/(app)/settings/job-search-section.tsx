"use client";

import { useId, useState } from "react";

import { KeyField } from "@/components/key-field";
import { useTrackSave } from "@/components/save-tracker";
import { toast, toastResult } from "@/components/toast";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Textarea } from "@/components/ui/textarea";
import { Toggle } from "@/components/ui/toggle";
import type { JobSource, JSearchHost } from "@/lib/job-search/search";
import { JSEARCH_KEY_URLS, type JobSearchSettingsView, type PortalFieldView, type PortalView } from "@/lib/job-search/sources";
import { cn } from "@/lib/cn";
import { ARCHIVE_DAYS, DEFAULT_ARCHIVE_DAYS } from "@/lib/settings";

import { savePortalField, savePortalKey, setPortalOn, testPortal, updateSettings } from "./actions";
import { BlockedCompanies } from "./blocked-companies";
import { SettingsSectionIntro } from "./settings-screen";

type Connection =
  | { status: "untested" }
  | { status: "testing" }
  | { status: "connected"; seconds: number }
  | { status: "failed"; message: string };

type Apply = (result: { ok: true; data: JobSearchSettingsView } | { ok: false; error: string }) => boolean;

/**
 * Settings → Job sources (E14-4, E22-3): the portals Find jobs searches. Any
 * number can be on, and each keeps its own fields. A field saves when you
 * leave it, and a key is never shown again. Below them, when untouched
 * postings move to the Archive (E22-7).
 */
export function JobSearchSection({
  initial,
  archiveDays = DEFAULT_ARCHIVE_DAYS,
  blocked = [],
  admin,
}: {
  initial: JobSearchSettingsView;
  /** Whether this person sets the job sources, for everyone on this copy. */
  admin: boolean;
  archiveDays?: number;
  /** hunt: the companies never shown. */
  blocked?: readonly { id: string; name: string }[];
}) {
  const track = useTrackSave();
  const [view, setView] = useState(initial);
  const [days, setDays] = useState(archiveDays);

  const changeDays = (next: number) => {
    const before = days;
    setDays(next);
    void track(updateSettings({ archiveAfterDays: next })).then((result) => {
      if (!result.ok) {
        setDays(before);
        toast(result.error);
      }
    });
  };

  const apply: Apply = (result) => {
    if (result.ok) setView(result.data);
    return result.ok;
  };

  return (
    <>
      <SettingsSectionIntro title="Job sources">
        {admin
          ? "Where Jobs looks for postings, for everyone on this copy. Switch on as many portals as you like: a search asks all of them, and each keeps its own key."
          : `A search asks ${view.portals.filter((portal) => portal.on).map((portal) => portal.name).join(", ") || "no job source yet: whoever runs this copy of hunt switches them on"}.`}
      </SettingsSectionIntro>
      <div className="flex flex-col gap-3">
        {admin && view.portals.map((portal) => (
          <PortalCard key={portal.id} portal={portal} apply={apply} track={track} />
        ))}
        <Card className="flex flex-col gap-3">
          <Select
            label="Move untouched postings to the archive after"
            hint="A posting you don't save, apply for or dismiss moves to Jobs → Archive this long after a search last found it. Nothing is removed unless you remove it."
            value={days}
            onChange={(event) => changeDays(Number(event.target.value))}
          >
            {ARCHIVE_DAYS.map((option) => (
              <option key={option} value={option}>
                {option} days
              </option>
            ))}
          </Select>
        </Card>
        <BlockedCompanies initial={blocked} />
      </div>
    </>
  );
}

function PortalCard({ portal, apply, track }: { portal: PortalView; apply: Apply; track: ReturnType<typeof useTrackSave> }) {
  const [connection, setConnection] = useState<Connection>({ status: "untested" });
  const changed = () => setConnection({ status: "untested" });

  const switchTo = async (on: boolean) => {
    changed();
    apply(toastResult(await track(setPortalOn({ portal: portal.id, on }))));
  };

  const saveField = async (field: string, value: string) => {
    changed();
    apply(toastResult(await track(savePortalField({ portal: portal.id, field, value }))));
  };

  const saveKey = async (field: string, change: { action: "set"; value: string } | { action: "clear" }) => {
    changed();
    return apply(toastResult(await track(savePortalKey({ portal: portal.id, field, change }))));
  };

  const test = async () => {
    if (connection.status === "testing") return;
    setConnection({ status: "testing" });
    const result = await testPortal({ portal: portal.id });
    if (!result.ok) setConnection({ status: "failed", message: result.error });
    else if (result.data.connected) setConnection({ status: "connected", seconds: result.data.seconds });
    else setConnection({ status: "failed", message: result.data.message });
  };

  return (
    <Card className="flex flex-col gap-5">
      <Toggle
        label={<span className="text-[15px] font-medium">{portal.name}</span>}
        description={
          <span className="flex flex-col gap-1">
            <span>{portal.description}</span>
            <span className="text-xs">{portal.tag}</span>
          </span>
        }
        checked={portal.on}
        onCheckedChange={(on) => void switchTo(on)}
      />
      {portal.on && (
        <>
          <p role="note" className="rounded-card bg-warning-surface px-4 py-3 text-meta text-warning">
            Your searches (keywords, place and filters) go to {portal.name}. Nothing from your profile does.
          </p>
          {portal.fields.length > 0 && (
            <div className="grid grid-cols-1 gap-x-[18px] gap-y-5 sm:grid-cols-2">
              {portal.fields.map((field) => (
                <PortalField key={field.name} portal={portal} field={field} onSave={saveField} onSaveKey={saveKey} />
              ))}
            </div>
          )}
          {portal.id === "FREEHIRE" && <p className="text-sm text-muted">No key needed.</p>}
          <div className="flex flex-wrap items-center gap-3.5 pt-1">
              <Button variant="secondary" onClick={() => void test()} disabled={connection.status === "testing"}>
                {connection.status === "testing" ? "Testing…" : "Test connection "}
                {connection.status !== "testing" && <span className="sr-only">to {portal.name}</span>}
              </Button>
              <ConnectionStatus connection={connection} portal={portal} />
            </div>
        </>
      )}
    </Card>
  );
}

function PortalField({
  portal,
  field,
  onSave,
  onSaveKey,
}: {
  portal: PortalView;
  field: PortalFieldView;
  onSave: (field: string, value: string) => Promise<void>;
  onSaveKey: (field: string, change: { action: "set"; value: string } | { action: "clear" }) => Promise<boolean>;
}) {
  const labelId = useId();
  const [text, setText] = useState(field.type === "text" ? field.value : "");
  if (field.type === "secret") {
    // JSearch's key comes from the host chosen beside it.
    const host = portal.fields.find((entry) => entry.type === "choice" && entry.name === "host");
    const href = portal.id === "JSEARCH" && host?.type === "choice" ? JSEARCH_KEY_URLS[host.value as JSearchHost] : portal.keyUrl;
    return (
      <KeyField
        label={field.label}
        keyState={field.keyState}
        getKey={{ href: href ?? "", text: keyLinkText(portal, host?.type === "choice" ? host.value : null) }}
        onSave={(change) => onSaveKey(field.name, change)}
      />
    );
  }
  if (field.type === "list") return <ListField key={field.value} field={field} onSave={onSave} />;
  if (field.type === "choice") {
    return (
      <div className="flex flex-col gap-[7px] sm:col-span-2">
        <span id={labelId} className="text-label text-muted">
          {field.label}
        </span>
        <SegmentedControl<string> aria-labelledby={labelId} size="sm" options={field.options} value={field.value} onValueChange={(value) => void onSave(field.name, value)} />
      </div>
    );
  }
  return (
    <Input
      label={field.label}
      value={text}
      spellCheck={false}
      autoComplete="off"
      inputClassName="font-mono text-[13.5px]"
      onChange={(event) => setText(event.target.value)}
      onBlur={() => {
        if (text.trim() !== field.value) void onSave(field.name, text);
      }}
    />
  );
}

/** A list field (E23, #238): one entry a line, saved when it loses focus; what's saved comes back tidied, one a line. */
function ListField({ field, onSave }: { field: Extract<PortalFieldView, { type: "list" }>; onSave: (field: string, value: string) => Promise<void> }) {
  const [text, setText] = useState(field.value);
  return (
    <Textarea
      label={field.label}
      hint={`${field.help ? `${field.help} ` : ""}One a line, up to ${field.max}.`}
      value={text}
      rows={Math.min(8, Math.max(3, text.split("\n").length + 1))}
      spellCheck={false}
      autoComplete="off"
      className="sm:col-span-2"
      textareaClassName="font-mono text-[13.5px]"
      onChange={(event) => setText(event.target.value)}
      onBlur={() => {
        if (text.trim() !== field.value) void onSave(field.name, text);
      }}
    />
  );
}

/** Where a portal's "get a key" link goes, in words. */
function keyLinkText(portal: PortalView, host: string | null): string {
  if (portal.id === "JSEARCH") return host === "rapidapi" ? "JSearch on RapidAPI" : "OpenWeb Ninja";
  if (portal.id === "ADZUNA") return "Adzuna's developer site";
  return `${portal.name}'s site`;
}

function ConnectionStatus({ connection, portal }: { connection: Connection; portal: { id: JobSource; name: string; quotaPeriod: string | null } }) {
  const [dot, text, message] =
    connection.status === "connected"
      ? ["bg-success", "text-success", `Connected · ${portal.name} answered in ${connection.seconds.toLocaleString("en-US")} s`]
      : connection.status === "failed"
        ? ["bg-error", "text-error", connection.message]
        : connection.status === "testing"
          ? ["bg-status-offer", "text-muted", "Sending a small search…"]
          : ["bg-faint", "text-muted", portal.id === "JSEARCH" ? "Not tested since your last change · a test uses one search from your plan" : "Not tested since your last change"];
  return (
    <p role="status" className={cn("flex items-center gap-2 text-control", text)}>
      <span aria-hidden className={cn("size-2 flex-none rounded-full", dot)} />
      {message}
    </p>
  );
}
