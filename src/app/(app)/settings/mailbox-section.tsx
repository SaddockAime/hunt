"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { useSafeTransition } from "@/hooks/use-safe-transition";

import { useTrackSave } from "@/components/save-tracker";
import { toast, toastResult } from "@/components/toast";
import { Button, buttonClassName } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Input } from "@/components/ui/input";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Select } from "@/components/ui/select";
import { cn } from "@/lib/cn";
import { checkMailbox, disconnectMailbox, saveMailbox, saveMicrosoftClient, testMailbox } from "@/lib/mail/actions";
import { MAILBOX_PRESETS, microsoftRedirectProblem } from "@/lib/mail/presets";

import { ReadingReplies, type ReadingSettings } from "./reading-replies";
import { SettingsSectionIntro } from "./settings-screen";

// hunt: Settings → Mailbox. Any mailbox through IMAP and SMTP with an app
// password, or Outlook.com and Microsoft 365 through the user's own Microsoft
// app registration. hunt reads the inbox for replies, and sends only when the
// user presses Send.

export type MailboxView = {
  kind: "imap" | "microsoft";
  email: string;
  imapHost: string;
  imapPort: number;
  smtpHost: string;
  smtpPort: number;
  username: string;
  lastSync: string | null;
  syncProblem: string | null;
} | null;

export type MicrosoftClientView = { id: string; secretState: "set" | "none" | "unreadable" };

/** What came back from Microsoft's sign-in, as a message. */
const MICROSOFT_MESSAGES: Record<string, string> = {
  connected: "Connected to Microsoft.",
  denied: "Microsoft wasn't given access, so nothing changed.",
  expired: "That took too long or didn't start here. Try connecting again.",
  rejected: "Microsoft refused the sign-in. Check the application ID and the secret's value below.",
  redirect: "Microsoft says this server's redirect address isn't registered on the app. Add the address shown below as a Web redirect URI.",
  unavailable: "Microsoft didn't answer, or had a problem. Try connecting again in a moment.",
  failed: "Connecting to Microsoft didn't work. Check the application ID and secret, and try again.",
  "not-configured": "Enter the Microsoft application ID and secret first. See the steps below.",
};

export function MailboxSection({
  mailbox,
  microsoft,
  redirectUri,
  gmailSends,
  outcome,
  reading,
  onlyWhileOpen = false,
}: {
  /** In the desktop app with its data on this computer: checks run only while it's open. */
  onlyWhileOpen?: boolean;
  /** Read replies, which mail and how often: the inbox check's settings, shared with Settings → Google. */
  reading: ReadingSettings;
  mailbox: MailboxView;
  microsoft: MicrosoftClientView;
  /** The address to register with Microsoft. */
  redirectUri: string;
  /** Gmail is connected and may send: it sends, and the mailbox is only read. */
  gmailSends: boolean;
  /** `?microsoft=` after Microsoft's sign-in. */
  outcome: string | null;
}) {
  const router = useRouter();
  const [way, setWay] = useState<"imap" | "microsoft">(mailbox?.kind ?? "imap");
  const [editing, setEditing] = useState(false);

  useEffect(() => {
    if (!outcome) return;
    const message = MICROSOFT_MESSAGES[outcome];
    if (message) toast(message);
    router.replace("/settings?section=mailbox", { scroll: false });
  }, [outcome, router]);

  return (
    <>
      <SettingsSectionIntro title="Mailbox">
        Connect the mailbox you apply from, without Google Cloud: hunt finds employers&apos; replies in its inbox and sends applications
        from it when you press Send. It never sends anything on its own, and never changes, moves or marks your mail.
      </SettingsSectionIntro>

      {gmailSends && (
        <p className="rounded-card border border-line bg-surface px-4 py-3 text-meta text-muted">
          Gmail is connected in Settings → Google, so hunt sends from Gmail. A mailbox here is still read for replies.
        </p>
      )}

      {mailbox && !editing ? (
        <>
          <Connected mailbox={mailbox} reads={reading.gmailRead} onEdit={() => setEditing(true)} />
          <ReadingReplies initial={reading} onlyWhileOpen={onlyWhileOpen} />
        </>
      ) : (
        <>
          {!mailbox && (
            <SegmentedControl<"imap" | "microsoft">
              aria-label="How to connect"
              options={[
                { value: "imap", label: "Any mailbox (IMAP)" },
                { value: "microsoft", label: "Outlook or Microsoft 365" },
              ]}
              value={way}
              onValueChange={setWay}
            />
          )}
          {way === "imap" || mailbox?.kind === "imap" ? (
            <ImapForm mailbox={mailbox} onDone={() => setEditing(false)} />
          ) : (
            <MicrosoftSetup client={microsoft} redirectUri={redirectUri} />
          )}
          {mailbox && editing && (
            <Button variant="text" size="sm" className="self-start" onClick={() => setEditing(false)}>
              Keep the saved settings
            </Button>
          )}
        </>
      )}
    </>
  );
}

function Connected({ mailbox, reads, onEdit }: { mailbox: NonNullable<MailboxView>; reads: boolean; onEdit: () => void }) {
  const router = useRouter();
  const [busy, start] = useSafeTransition();
  const [confirming, setConfirming] = useState(false);
  const run = (work: () => Promise<Parameters<typeof toastResult>[0]>) =>
    start(async () => {
      toastResult(await work());
      router.refresh();
    });

  return (
    <Card className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p role="status" className="flex items-center gap-2 text-control">
          <span aria-hidden className="size-2 flex-none rounded-full bg-success" />
          Connected as <span className="font-medium">{mailbox.email}</span>{" "}
          <span className="text-muted">{mailbox.kind === "microsoft" ? "through Microsoft" : `through ${mailbox.imapHost}`}</span>
        </p>
        <Button variant="danger-outline" size="sm" onClick={() => setConfirming(true)}>
          Disconnect
        </Button>
      </div>
      <p className={cn("text-control", mailbox.syncProblem ? "text-error" : "text-muted")} role={mailbox.syncProblem ? "alert" : undefined}>
        {mailbox.syncProblem ??
          (!reads
            ? "Read replies is off, so hunt only sends from this mailbox."
            : mailbox.lastSync
              ? `Last checked ${mailbox.lastSync}`
              : "Not checked yet. hunt checks it with the inbox, every few minutes.")}
      </p>
      <div className="flex flex-wrap gap-2 border-t border-line pt-3">
        <Button variant="secondary" size="sm" disabled={busy} onClick={() => run(() => checkMailbox({}))}>
          Check now
        </Button>
        <Button variant="secondary" size="sm" disabled={busy} onClick={() => run(() => testMailbox({}))}>
          Test connection
        </Button>
        {mailbox.kind === "imap" ? (
          <Button variant="text" size="sm" onClick={onEdit}>
            Change settings
          </Button>
        ) : (
          <a href="/api/microsoft/connect" className={buttonClassName("text", "sm")}>
            Connect again
          </a>
        )}
      </div>
      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title="Disconnect your mailbox?"
        description="hunt forgets its password or access. Mail already in hunt stays; nothing new comes in until you connect again."
        confirmLabel="Disconnect"
        onConfirm={() => run(() => disconnectMailbox({}))}
      />
    </Card>
  );
}

const external = (href: string, children: ReactNode) => (
  <a href={href} target="_blank" rel="noopener noreferrer" className="font-medium underline underline-offset-2 hover:text-ink">
    {children}
    <span className="sr-only"> (opens in a new tab)</span>
  </a>
);

/** The IMAP and SMTP form; Connect signs in to both before anything is saved. */
export function ImapForm({ mailbox, onDone }: { mailbox: MailboxView; onDone?: () => void }) {
  const router = useRouter();
  const saved = mailbox?.kind === "imap" ? mailbox : null;
  const [preset, setPreset] = useState(saved ? (MAILBOX_PRESETS.find((entry) => entry.imap.host === saved.imapHost)?.id ?? "other") : "gmail");
  const chosen = MAILBOX_PRESETS.find((entry) => entry.id === preset) ?? MAILBOX_PRESETS[0];
  const [fields, setFields] = useState({
    email: saved?.email ?? "",
    username: saved?.username ?? "",
    password: "",
    imapHost: saved?.imapHost ?? chosen.imap.host,
    imapPort: String(saved?.imapPort ?? chosen.imap.port),
    smtpHost: saved?.smtpHost ?? chosen.smtp.host,
    smtpPort: String(saved?.smtpPort ?? chosen.smtp.port),
  });
  const [connecting, start] = useSafeTransition();
  // hunt: a known provider's servers are filled in and folded away; they show for another provider, or on request.
  const [servers, setServers] = useState(false);
  const showServers = servers || preset === "other";
  const set = (name: keyof typeof fields) => (event: { target: { value: string } }) => setFields({ ...fields, [name]: event.target.value });

  const choose = (id: string) => {
    const next = MAILBOX_PRESETS.find((entry) => entry.id === id) ?? MAILBOX_PRESETS[0];
    setPreset(next.id);
    setFields({ ...fields, imapHost: next.imap.host, imapPort: String(next.imap.port), smtpHost: next.smtp.host, smtpPort: String(next.smtp.port) });
  };

  const connect = (event: FormEvent) => {
    event.preventDefault();
    start(async () => {
      const result = toastResult(
        await saveMailbox({
          email: fields.email,
          username: fields.username.trim() || fields.email,
          password: fields.password,
          imapHost: fields.imapHost,
          imapPort: Number(fields.imapPort) || 0,
          smtpHost: fields.smtpHost,
          smtpPort: Number(fields.smtpPort) || 0,
        }),
      );
      if (result.ok) {
        onDone?.();
        router.refresh();
      }
    });
  };

  return (
    <Card>
      <form aria-label="Connect a mailbox" className="flex flex-col gap-5" onSubmit={connect}>
        <div className="flex flex-col gap-2">
          <Select label="Provider" value={preset} onChange={(event) => choose(event.target.value)} className="sm:w-72">
            {MAILBOX_PRESETS.map((entry) => (
              <option key={entry.id} value={entry.id}>
                {entry.label}
              </option>
            ))}
          </Select>
          <p className="text-meta text-muted">
            {chosen.note} {chosen.appPasswords && external(chosen.appPasswords, "Make an app password")}
          </p>
          {chosen.steps && (
            <ol aria-label={`Making an app password for ${chosen.label}`} className="ml-5 flex list-decimal flex-col gap-1 text-meta text-muted">
              {chosen.steps.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>
          )}
        </div>
        <div className="grid grid-cols-1 gap-x-[18px] gap-y-5 sm:grid-cols-2">
          <Input label="Email address" type="email" autoComplete="email" required value={fields.email} onChange={set("email")} />
          <Input label="User name" hint="Empty uses the email address" autoComplete="username" spellCheck={false} value={fields.username} onChange={set("username")} />
          <Input
            label="App password"
            type="password"
            autoComplete="new-password"
            hint={saved ? "Empty keeps the saved one, unless a server or the user name changes" : "Stored encrypted on your server"}
            required={!saved}
            value={fields.password}
            onChange={set("password")}
          />
          {showServers && (
            <>
              <span aria-hidden className="max-sm:hidden" />
              <Input label="IMAP server (reading)" spellCheck={false} required value={fields.imapHost} onChange={set("imapHost")} />
              <Input label="IMAP port" inputMode="numeric" required value={fields.imapPort} onChange={set("imapPort")} />
              <Input label="SMTP server (sending)" spellCheck={false} required value={fields.smtpHost} onChange={set("smtpHost")} />
              <Input label="SMTP port" inputMode="numeric" required value={fields.smtpPort} onChange={set("smtpPort")} />
            </>
          )}
        </div>
        {showServers ? (
          <p className="text-meta text-muted">
            Ports 993 and 465 are encrypted from the start; any other port must offer STARTTLS, or hunt won&apos;t send the password.
          </p>
        ) : (
          <p className="text-meta text-muted">
            hunt knows {chosen.label}&apos;s mail servers.{" "}
            <button type="button" className="underline underline-offset-2 hover:text-ink" onClick={() => setServers(true)}>
              Change them
            </button>{" "}
            only if your provider told you to.
          </p>
        )}
        <Button type="submit" className="self-start" disabled={connecting}>
          {connecting ? "Signing in…" : "Connect"}
        </Button>
      </form>
    </Card>
  );
}

/** Outlook.com and Microsoft 365: the app registration, step by step, then the sign-in. */
function MicrosoftSetup({ client, redirectUri }: { client: MicrosoftClientView; redirectUri: string }) {
  const redirectProblem = microsoftRedirectProblem(redirectUri);
  const track = useTrackSave();
  const router = useRouter();
  const [id, setId] = useState(client.id);
  const [secret, setSecret] = useState("");
  const ready = Boolean(client.id) && client.secretState === "set";

  const save = async (change: Parameters<typeof saveMicrosoftClient>[0]) => {
    if (toastResult(await track(saveMicrosoftClient(change))).ok) router.refresh();
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(redirectUri);
      toast("Copied the redirect URI.");
    } catch {
      toast("That didn't copy. Select it and copy it yourself.");
    }
  };

  return (
    <Card className="flex flex-col gap-4 text-sm">
      <ol aria-label="Set up Microsoft" className="flex list-decimal flex-col gap-3.5 pl-5">
        <li>
          Sign in to the {external("https://entra.microsoft.com/#view/Microsoft_AAD_RegisteredApps/ApplicationsListBlade", "Microsoft Entra admin center")}{" "}
          with your Microsoft account and open <span className="font-medium">App registrations</span>. Press{" "}
          <span className="font-medium">New registration</span>.
        </li>
        <li>
          Name it hunt. Under <span className="font-medium">Supported account types</span>, choose the one for{" "}
          <span className="font-medium">any organizational directory and personal Microsoft accounts</span>.
        </li>
        <li>
          Under <span className="font-medium">Redirect URI</span>, choose <span className="font-medium">Web</span> and add:
          <span className="mt-1.5 flex flex-wrap items-center gap-2">
            <code className="rounded-control border border-line-field bg-input px-2 py-1 font-mono text-label [overflow-wrap:anywhere]">{redirectUri}</code>
            <Button variant="text" size="sm" onClick={() => void copy()}>
              Copy
            </Button>
          </span>
          Then press <span className="font-medium">Register</span>.
          {redirectProblem && (
            <span role="note" className="mt-1.5 block rounded-control border border-line bg-card px-3 py-2 text-meta text-warning">
              {redirectProblem}
            </span>
          )}
        </li>
        <li>
          Copy the <span className="font-medium">Application (client) ID</span> from the overview into the field below.
        </li>
        <li>
          Under <span className="font-medium">Certificates &amp; secrets</span>, make a <span className="font-medium">New client secret</span> and
          paste its <span className="font-medium">Value</span> below (not its ID). Microsoft shows it once.
        </li>
        <li>
          Press <span className="font-medium">Connect with Microsoft</span>, and allow reading and sending mail.
        </li>
      </ol>
      <p className="text-meta text-muted">
        hunt asks Microsoft to read your mail (Mail.Read), to find replies, and to send mail (Mail.Send), only when you press Send.
        A secret expires after the time you chose; make a new one then.
      </p>
      <div className="grid grid-cols-1 gap-x-[18px] gap-y-5 border-t border-line pt-4 sm:grid-cols-2">
        <Input
          label="Application (client) ID"
          value={id}
          spellCheck={false}
          autoComplete="off"
          inputClassName="font-mono text-[13.5px]"
          onChange={(event) => setId(event.target.value)}
          onBlur={() => id.trim() !== client.id && void save({ id })}
        />
        <Input
          label="Client secret"
          type="password"
          autoComplete="off"
          value={secret}
          placeholder={client.secretState === "set" ? "Saved · type a new secret to replace it" : "Stored encrypted on your server"}
          error={client.secretState === "unreadable" ? "The saved secret can't be read, probably since DOSSIER_SECRET changed. Enter it again." : undefined}
          onChange={(event) => setSecret(event.target.value)}
          onBlur={() => {
            if (!secret.trim()) return;
            void save({ secret: { action: "set", value: secret } }).then(() => setSecret(""));
          }}
        />
      </div>
      {ready ? (
        <a href="/api/microsoft/connect" className={buttonClassName("primary", "md", "self-start hover:text-on-primary")}>
          Connect with Microsoft
        </a>
      ) : (
        <p className="text-meta text-muted">Connect with Microsoft appears once both are saved.</p>
      )}
    </Card>
  );
}
