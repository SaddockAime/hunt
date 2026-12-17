"use client";

import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { useSafeTransition } from "@/hooks/use-safe-transition";

import { useTrackSave } from "@/components/save-tracker";
import { toast, toastResult } from "@/components/toast";
import { Button, buttonClassName } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Input } from "@/components/ui/input";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Select } from "@/components/ui/select";
import { Toggle } from "@/components/ui/toggle";
import { checkInbox, disconnectGoogleAccount, saveGoogleClient, saveGoogleSettings, testConnection } from "@/lib/google/actions";
import { redirectProblem } from "@/lib/google/redirect-check";
import type { ConnectionCheck } from "@/lib/google/test-connection";
import { cn } from "@/lib/cn";

import { SettingsSectionIntro } from "./settings-screen";

export type GoogleSettings = {
  gmailRead: boolean;
  gmailScope: "known" | "all";
  gmailInterval: number;
  calendarAvailability: boolean;
  calendarEvents: boolean;
  calendarId: string;
  workDays: number[];
  workStart: string;
  workEnd: string;
  workTimeZone: string | null;
  slotMinutes: number;
  bufferMinutes: number;
};

/** Where each part of the OAuth client comes from; the secret itself never reaches the browser. */
export type GoogleClientView = {
  id: string;
  idState: "set" | "env" | "none" | "unreadable";
  secretState: "set" | "env" | "none" | "unreadable";
};

export type GoogleConnectionView =
  | { status: "not-configured" }
  | { status: "disconnected" }
  | {
      status: "connected";
      email: string;
      canSend: boolean;
      canRead: boolean;
      canUseCalendar: boolean;
      lastSync: string | null;
      syncProblem: string | null;
      signInProblem: string | null;
    };

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const INTERVALS = [5, 10, 15, 30, 60];
const LENGTHS = [15, 30, 45, 60, 90];
const BUFFERS = [0, 10, 15, 30];

/** What came back from Google's consent page, as a message. */
export const CALLBACK_MESSAGES: Record<string, string> = {
  connected: "Connected to Google.",
  denied: "Google wasn't given access, so nothing changed.",
  expired: "That took too long or didn't start here. Try connecting again.",
  rejected: "Google refused the sign-in. Check the client ID and secret below.",
  redirect: "Google says this server's redirect address isn't registered for the OAuth client. Add the address shown below to its authorized redirect URIs.",
  unavailable: "Google didn't answer, or had a problem. Try connecting again in a moment.",
  failed: "Connecting to Google didn't work. Try again.",
  "not-configured": "Google isn't set up on this server yet. See the steps below.",
};

/**
 * Settings → Google (E15-1): connect Gmail and Calendar, choose what Dossier
 * reads, and set the working hours that interview times are offered in.
 * Every field saves on its own. Nothing is ever sent without asking.
 */
export function GoogleSection({
  connection,
  client,
  initial,
  browserTimeZone,
  redirectUri,
  publicUrlSet = false,
  inDesktopApp = false,
}: {
  connection: GoogleConnectionView;
  client: GoogleClientView;
  initial: GoogleSettings;
  browserTimeZone: string | null;
  /** The address to register in Google Cloud. */
  redirectUri: string;
  /** hunt: whether DOSSIER_PUBLIC_URL fixes that address. */
  publicUrlSet?: boolean;
  /** On this computer, in the desktop app: Google's sign-in opens in the browser, signed in by the app (#327). */
  inDesktopApp?: boolean;
}) {
  const track = useTrackSave();
  const router = useRouter();
  const [settings, setSettings] = useState(initial);
  const [timeZone, setTimeZone] = useState(initial.workTimeZone ?? "");
  const [calendarId, setCalendarId] = useState(initial.calendarId);
  const [confirming, setConfirming] = useState(false);
  const [checking, startChecking] = useSafeTransition();

  const change = (next: Partial<GoogleSettings>) => {
    const previous = settings;
    setSettings({ ...settings, ...next });
    void track(saveGoogleSettings(next as Parameters<typeof saveGoogleSettings>[0])).then((result) => {
      if (!toastResult(result).ok) setSettings(previous);
    });
  };

  const toggleDay = (day: number) =>
    change({ workDays: settings.workDays.includes(day) ? settings.workDays.filter((entry) => entry !== day) : [...settings.workDays, day].sort((a, b) => a - b) });

  const disconnect = async () => {
    if (toastResult(await disconnectGoogleAccount({})).ok) router.refresh();
  };

  const checkNow = () =>
    startChecking(async () => {
      toastResult(await checkInbox({}));
      router.refresh();
    });

  if (connection.status === "not-configured") return <SetupSteps redirectUri={redirectUri} client={client} publicUrlSet={publicUrlSet} />;

  return (
    <>
      <SettingsSectionIntro title="Google">
        Send applications from your Gmail, see employers&apos; replies next to each application, and offer interview times from your
        calendar. hunt always asks before it sends anything.
      </SettingsSectionIntro>

      <Card className="flex flex-col gap-4">
        {connection.status === "connected" ? (
          <>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p role="status" className="flex items-center gap-2 text-control">
                <span aria-hidden className="size-2 flex-none rounded-full bg-success" />
                Connected as <span className="font-medium">{connection.email}</span>
              </p>
              <Button variant="danger-outline" size="sm" onClick={() => setConfirming(true)}>
                Disconnect
              </Button>
            </div>
            {connection.signInProblem && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-line px-4 py-3">
                <p role="alert" className="text-control text-error">
                  {connection.signInProblem} Until then, hunt doesn&apos;t check your mail or calendar.
                </p>
                <a href="/api/google/connect" className={buttonClassName("secondary", "sm")}>
                  Connect again
                </a>
              </div>
            )}
            <ul className="flex flex-col gap-1.5 text-meta text-muted">
              <Permission granted={connection.canSend} group="send" label="Send email from your address" />
              <Permission granted={connection.canRead} group="read" label="Read your mail, to find replies to your applications" />
              <Permission granted={connection.canUseCalendar} group="calendar" label="See when you're free and add interviews to your calendar" />
            </ul>
            <TestConnection />
          </>
        ) : (
          <div className="flex flex-col items-start gap-3">
            <p className="text-sm text-muted">
              You&apos;ll sign in on Google&apos;s own page and choose what hunt may do. Tokens are stored encrypted on your server and
              never leave it, except to talk to Google.
            </p>
            <a href="/api/google/connect" className={buttonClassName("primary", "md", "hover:text-on-primary")}>
              Connect Google account
            </a>
            {inDesktopApp && (
              <p className="flex flex-wrap items-center gap-x-2 text-meta text-muted">
                Google&apos;s sign-in opens in your browser. Once it says Connected, come back here.
                <button type="button" className="underline underline-offset-2 hover:text-ink" onClick={() => router.refresh()}>
                  Check again
                </button>
              </p>
            )}
          </div>
        )}
      </Card>

      {connection.status === "connected" && (
        <>
          <Card padding="none" className="flex flex-col px-7 pt-1.5 pb-5">
            <Toggle
              className="py-4"
              label="Read replies"
              description="Check Gmail for employers' replies, link them to applications and have the AI read them."
              checked={settings.gmailRead}
              disabled={!connection.canRead}
              onCheckedChange={(gmailRead) => change({ gmailRead })}
            />
            {settings.gmailRead && connection.canRead && (
              <div className="flex flex-col gap-4 border-t border-line pt-4">
                <div className="flex flex-col gap-[7px]">
                  <span id="gmail-scope" className="text-label text-muted">
                    Which mail
                  </span>
                  <SegmentedControl<"known" | "all">
                    aria-labelledby="gmail-scope"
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
                <div className="flex flex-wrap items-end gap-4">
                  <Select
                    label="Check every"
                    className="w-40"
                    value={settings.gmailInterval}
                    onChange={(event) => change({ gmailInterval: Number(event.target.value) })}
                  >
                    {INTERVALS.map((minutes) => (
                      <option key={minutes} value={minutes}>
                        {minutes} minutes
                      </option>
                    ))}
                  </Select>
                  <Button variant="secondary" onClick={checkNow} disabled={checking}>
                    {checking ? "Checking…" : "Check now"}
                  </Button>
                  <p role="status" className={cn("flex items-center gap-2 pb-2 text-control", connection.syncProblem ? "text-error" : "text-muted")}>
                    {connection.syncProblem ?? (connection.lastSync ? `Last checked ${connection.lastSync}` : "Not checked yet")}
                  </p>
                </div>
                {inDesktopApp && <p className="text-meta text-muted">On this computer, hunt checks only while it&apos;s open; it catches up when you open it.</p>}
              </div>
            )}
          </Card>

          <Card padding="none" className="flex flex-col px-7 pt-1.5 pb-6">
            <Toggle
              className="py-4"
              label="Offer times from my calendar"
              description="When an employer asks to meet, the drafted answer offers times you're free."
              checked={settings.calendarAvailability}
              disabled={!connection.canUseCalendar}
              onCheckedChange={(calendarAvailability) => change({ calendarAvailability })}
            />
            <Toggle
              className="border-t border-line py-4"
              label="Add interviews to my calendar"
              description="Once a time is agreed, add it with a link back to the application, and keep it in step: a time changed here or in Google changes on both sides."
              checked={settings.calendarEvents}
              disabled={!connection.canUseCalendar}
              onCheckedChange={(calendarEvents) => change({ calendarEvents })}
            />
            <div className="grid gap-x-[18px] gap-y-5 border-t border-line pt-5 sm:grid-cols-2">
              <div className="flex flex-col gap-[7px] sm:col-span-2">
                <span id="work-days" className="text-label text-muted">
                  Working days
                </span>
                <div role="group" aria-labelledby="work-days" className="flex flex-wrap gap-1.5">
                  {DAYS.map((label, index) => {
                    const on = settings.workDays.includes(index + 1);
                    return (
                      <button
                        key={label}
                        type="button"
                        aria-pressed={on}
                        onClick={() => toggleDay(index + 1)}
                        className={cn(
                          "min-w-12 rounded-control border px-2.5 py-1.5 text-control",
                          on ? "border-primary bg-selected font-medium text-ink" : "border-line-field bg-input text-muted hover:border-line-strong",
                        )}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>
              </div>
              <Input label="From" type="time" value={settings.workStart} onChange={(event) => event.target.value && change({ workStart: event.target.value })} />
              <Input label="Until" type="time" value={settings.workEnd} onChange={(event) => event.target.value && change({ workEnd: event.target.value })} />
              <Select label="Interview length" value={settings.slotMinutes} onChange={(event) => change({ slotMinutes: Number(event.target.value) })}>
                {LENGTHS.map((minutes) => (
                  <option key={minutes} value={minutes}>
                    {minutes} minutes
                  </option>
                ))}
              </Select>
              <Select label="Keep free around meetings" value={settings.bufferMinutes} onChange={(event) => change({ bufferMinutes: Number(event.target.value) })}>
                {BUFFERS.map((minutes) => (
                  <option key={minutes} value={minutes}>
                    {minutes === 0 ? "No gap" : `${minutes} minutes`}
                  </option>
                ))}
              </Select>
              <Input
                label="Time zone"
                placeholder={browserTimeZone ?? "Europe/Berlin"}
                hint={browserTimeZone ? `Empty uses your browser's: ${browserTimeZone}` : "Empty uses your browser's"}
                value={timeZone}
                spellCheck={false}
                onChange={(event) => setTimeZone(event.target.value)}
                onBlur={() => timeZone.trim() !== (settings.workTimeZone ?? "") && change({ workTimeZone: timeZone.trim() || null })}
              />
              <Input
                label="Calendar"
                hint="primary is your main calendar; or a calendar's ID from Google Calendar's settings"
                value={calendarId}
                spellCheck={false}
                onChange={(event) => setCalendarId(event.target.value)}
                onBlur={() => calendarId.trim() && calendarId.trim() !== settings.calendarId && change({ calendarId: calendarId.trim() })}
              />
            </div>
          </Card>
        </>
      )}

      <ClientCard initial={client} connected={connection.status === "connected"} />

      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title="Disconnect Google?"
        description="hunt's access is revoked at Google. Mail already in hunt stays; nothing new comes in until you connect again."
        confirmLabel="Disconnect"
        onConfirm={() => void disconnect()}
      />
    </>
  );
}

/** A permission and, while it's missing, the link to allow it. */
function Permission({ granted, group, label }: { granted: boolean; group: string; label: string }) {
  return (
    <li className="flex flex-wrap items-center gap-2">
      <span aria-hidden className={cn("size-1.5 flex-none rounded-full", granted ? "bg-success" : "bg-faint")} />
      <span className={cn(granted && "text-ink")}>{label}</span>
      {!granted && (
        <a href={`/api/google/connect?scopes=${group}`} className="underline underline-offset-3">
          Allow
        </a>
      )}
      <span className="sr-only">{granted ? "(allowed)" : "(not allowed)"}</span>
    </li>
  );
}

/** Before the server has a Google client: how to make one. */
/** hunt: one harmless read for each permission, to see that it works. Nothing is sent. */
function TestConnection() {
  const [checks, setChecks] = useState<ConnectionCheck[] | null>(null);
  const [testing, startTesting] = useSafeTransition();
  const test = () =>
    startTesting(async () => {
      const result = await testConnection({});
      if (result.ok) setChecks(result.data);
      else toastResult(result);
    });
  return (
    <div className="flex flex-col items-start gap-2 border-t border-line pt-3">
      <Button variant="secondary" size="sm" onClick={test} disabled={testing}>
        {testing ? "Testing…" : "Test connection"}
      </Button>
      {checks && (
        <ul aria-label="Connection test" className="flex flex-col gap-1 text-meta">
          {checks.map((check) => (
            <li key={check.group} className={check.ok ? "text-ink" : "text-error"}>
              <span aria-hidden="true">{check.ok ? "✓ " : "✗ "}</span>
              {check.text}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** hunt: a link to a page of Google Cloud Console, in a new tab. */
function Console({ path, children }: { path: string; children: ReactNode }) {
  return (
    <a href={`https://console.cloud.google.com${path}`} target="_blank" rel="noopener noreferrer" className="font-medium underline underline-offset-2 hover:text-ink">
      {children}
      <span className="sr-only"> (opens in a new tab)</span>
    </a>
  );
}

/**
 * hunt: the guided setup. Each person uses their own Google OAuth client, so
 * Google only ever deals with them: hunt has no Google app of its own. The
 * steps follow Google Cloud Console's own names, each linked to its page.
 */
function SetupSteps({ redirectUri, client, publicUrlSet }: { redirectUri: string; client: GoogleClientView; publicUrlSet: boolean }) {
  const problem = redirectProblem(redirectUri);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(redirectUri);
      toast("Copied the redirect URI.");
    } catch {
      toast("That didn't copy. Select it and copy it yourself.");
    }
  };
  return (
    <>
      <SettingsSectionIntro title="Google">
        Connect Gmail and Google Calendar to send applications from your address, see replies next to each application and offer
        interview times. Google asks for an OAuth client of your own first: about 10 minutes, once, in Google Cloud Console. It&apos;s free.
      </SettingsSectionIntro>
      {problem && (
        <p role="alert" className="rounded-card border border-warning-line bg-warning-surface px-4 py-3 text-sm text-ink">
          {problem}
        </p>
      )}
      <Card className="flex flex-col gap-4 text-sm">
        <ol aria-label="Set up Google" className="flex list-decimal flex-col gap-3.5 pl-5">
          <li>
            <Console path="/projectcreate">Create a project</Console> in Google Cloud Console, named hunt for example, with your
            Google account.
          </li>
          <li>
            In that project, turn on the <Console path="/apis/library/gmail.googleapis.com">Gmail API</Console> and the{" "}
            <Console path="/apis/library/calendar-json.googleapis.com">Google Calendar API</Console>: <span className="font-medium">Enable</span> on each.
          </li>
          <li>
            Open <Console path="/auth/overview">Google Auth Platform</Console> and press <span className="font-medium">Get started</span>.
            Give the app a name (hunt) and your email, choose <span className="font-medium">External</span>, and finish.
          </li>
          <li>
            Under <Console path="/auth/audience">Audience</Console>, press <span className="font-medium">Publish app</span>, so it says{" "}
            <span className="font-medium">In production</span>. Left in Testing, Google stops hunt&apos;s access every 7 days. You don&apos;t
            need Google&apos;s verification for your own use: when you connect, Google says it hasn&apos;t verified the app. It&apos;s yours,
            so choose <span className="font-medium">Advanced</span>, then <span className="font-medium">Go to hunt</span>.
          </li>
          <li>
            Under <Console path="/auth/clients">Clients</Console>, press <span className="font-medium">Create client</span>, choose{" "}
            <span className="font-medium">Web application</span>, and add this under <span className="font-medium">Authorised redirect URIs</span>:
            <span className="mt-1.5 flex flex-wrap items-center gap-2">
              <code className="rounded-control border border-line-field bg-input px-2 py-1 font-mono text-label [overflow-wrap:anywhere]">
                {redirectUri}
              </code>
              <Button variant="text" size="sm" onClick={() => void copy()}>
                Copy
              </Button>
            </span>
            {!publicUrlSet && (
              <span className="mt-1.5 block text-meta text-muted">
                It&apos;s the address you opened hunt at. If you open hunt at another one too, set DOSSIER_PUBLIC_URL to the one to use, so
                Google always gets this one.
              </span>
            )}
          </li>
          <li>
            Google shows the client&apos;s ID and secret. Paste them below, then press <span className="font-medium">Connect Google account</span>.
          </li>
        </ol>
        <div className="flex flex-col gap-1.5 border-t border-line pt-3.5">
          <h3 className="text-control font-medium">What hunt asks Google for</h3>
          <ul className="flex flex-col gap-1 text-meta text-muted">
            <li>Sending applications and replies from your address: send email only (gmail.send). It can&apos;t read your mail with it.</li>
            <li>Finding employers&apos; replies: read your mail (gmail.readonly). Mail that isn&apos;t about your applications is left alone.</li>
            <li>Interview times: see when you&apos;re busy (calendar.freebusy) and add interviews (calendar.events).</li>
          </ul>
          <p className="text-meta text-muted">Google&apos;s page lets you untick any of them; hunt then does without that part.</p>
        </div>
      </Card>
      <ClientCard initial={client} connected={false} />
    </>
  );
}

const SECRET_PLACEHOLDER: Record<GoogleClientView["secretState"], string> = {
  set: "Saved · type a new secret to replace it",
  env: "Using DOSSIER_GOOGLE_CLIENT_SECRET · type one to save it here",
  none: "Stored encrypted on your server",
  unreadable: "Stored encrypted on your server",
};

/**
 * The OAuth client: its ID, and a write-only secret, each saved when you
 * leave its field. Saved here, they override the DOSSIER_GOOGLE_CLIENT_*
 * variables. A different client ID disconnects the account.
 */
export function ClientCard({ initial, connected }: { initial: GoogleClientView; connected: boolean }) {
  const track = useTrackSave();
  const router = useRouter();
  const [view, setView] = useState(initial);
  const [id, setId] = useState(initial.id);
  const [secret, setSecret] = useState("");

  const save = async (change: Parameters<typeof saveGoogleClient>[0]) => {
    const result = toastResult(await track(saveGoogleClient(change)));
    if (!result.ok) return false;
    setView(result.data);
    setId(result.data.id);
    router.refresh();
    return true;
  };

  const saveId = () => {
    if (id.trim() === view.id) return;
    void save({ id });
  };
  const saveSecret = async () => {
    if (!secret.trim()) return;
    if (await save({ secret: { action: "set", value: secret } })) setSecret("");
  };

  return (
    <Card className="flex flex-col gap-5">
      <div className="flex flex-col gap-1">
        <h3 className="text-control font-medium">OAuth client</h3>
        <p className="text-meta text-muted">
          {connected ? "Changing the client ID disconnects your Google account; connect again afterwards." : "Saved on this server, so no restart is needed."}
        </p>
      </div>
      <div className="grid grid-cols-1 gap-x-[18px] gap-y-5 sm:grid-cols-2">
        <Input
          label="Client ID"
          value={id}
          placeholder={view.idState === "env" ? "Using DOSSIER_GOOGLE_CLIENT_ID" : "…apps.googleusercontent.com"}
          hint={view.idState === "env" ? "From DOSSIER_GOOGLE_CLIENT_ID · type one to save it here" : undefined}
          spellCheck={false}
          autoComplete="off"
          inputClassName="font-mono text-[13.5px]"
          onChange={(event) => setId(event.target.value)}
          onBlur={saveId}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              saveId();
            }
          }}
        />
        <div className="flex flex-col gap-2.5">
          <Input
            label="Client secret"
            type="password"
            autoComplete="off"
            value={secret}
            placeholder={SECRET_PLACEHOLDER[view.secretState]}
            error={view.secretState === "unreadable" ? "The saved secret can't be read, probably since DOSSIER_SECRET changed. Enter it again." : undefined}
            onChange={(event) => setSecret(event.target.value)}
            onBlur={() => void saveSecret()}
            onKeyDown={(event) => {
              if (event.key === "Enter" && secret.trim()) {
                event.preventDefault();
                void saveSecret();
              }
            }}
          />
          {(view.secretState === "set" || view.secretState === "unreadable") && (
            <Button variant="text" size="sm" className="self-start" onClick={() => void save({ secret: { action: "clear" } })}>
              Remove saved secret
            </Button>
          )}
        </div>
      </div>
    </Card>
  );
}
