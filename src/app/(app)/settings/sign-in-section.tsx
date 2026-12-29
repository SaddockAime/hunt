"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState, type FormEvent } from "react";
import { useSafeTransition } from "@/hooks/use-safe-transition";
import { encode } from "uqr";

import { toast, toastResult } from "@/components/toast";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { copyText } from "@/lib/copy-text";

import { SettingsSectionIntro } from "./settings-screen";
import { changePassword, confirmTwoStep, newRecoveryCodes, startTwoStep, stopTwoStep } from "./sign-in-actions";

export type SignInView = { on: false } | { on: true; since: string; recoveryLeft: number };

/**
 * hunt: Settings → Sign-in. Two-step sign-in asks for a code from an
 * authenticator app after the password: worth turning on once hunt can be
 * reached from the internet. Recovery codes get in when the phone is lost.
 */
export function SignInSection({ email, view }: { email: string; view: SignInView }) {
  const [codes, setCodes] = useState<string[] | null>(null);

  return (
    <>
      <SettingsSectionIntro title="Sign-in">
        You sign in as {email} with your password. With two-step sign-in, hunt also asks for a code from an authenticator app on your phone, so
        a stolen password isn&apos;t enough.
      </SettingsSectionIntro>
      {codes ? (
        <RecoveryCodes codes={codes} onDone={() => setCodes(null)} />
      ) : view.on ? (
        <TwoStepOn since={view.since} recoveryLeft={view.recoveryLeft} onNewCodes={setCodes} />
      ) : (
        <TwoStepSetup onOn={setCodes} />
      )}
      <ChangePassword />
    </>
  );
}

function ChangePassword() {
  const empty = { current: "", password: "", confirm: "" };
  const [values, setValues] = useState(empty);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useSafeTransition();

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (pending) return;
    startTransition(async () => {
      const result = await changePassword(values);
      if (!result.ok) return setError(result.error);
      toastResult(result);
      setValues(empty);
    });
  };

  const field = (name: keyof typeof empty, label: string) => (
    <Input
      label={label}
      type="password"
      autoComplete={name === "current" ? "current-password" : "new-password"}
      value={values[name]}
      onChange={(event) => {
        setValues({ ...values, [name]: event.target.value });
        setError(null);
      }}
      className="w-64"
    />
  );

  return (
    <Card className="flex flex-col items-start gap-3">
      <h3 className="text-control font-medium">Change your password</h3>
      <form onSubmit={submit} noValidate className="flex flex-col items-start gap-3">
        {field("current", "Your password now")}
        {field("password", "New password")}
        {field("confirm", "The new password again")}
        {error && (
          <p role="alert" className="text-meta text-error">
            {error}
          </p>
        )}
        <Button type="submit" variant="secondary" size="sm" disabled={pending || !values.current || !values.password || !values.confirm}>
          Change password
        </Button>
      </form>
    </Card>
  );
}

function TwoStepSetup({ onOn }: { onOn: (codes: string[]) => void }) {
  const [setup, setSetup] = useState<{ key: string; url: string } | null>(null);
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useSafeTransition();

  const start = () =>
    startTransition(async () => {
      const result = toastResult(await startTwoStep({}));
      if (result.ok) setSetup(result.data);
    });

  const confirm = (event: FormEvent) => {
    event.preventDefault();
    if (!setup || pending) return;
    startTransition(async () => {
      const result = await confirmTwoStep({ key: setup.key, code, password });
      if (!result.ok) return setError(result.error);
      toastResult(result);
      onOn(result.data.codes);
    });
  };

  if (!setup) {
    return (
      <Card className="flex flex-col items-start gap-3">
        <p role="status" className="flex items-center gap-2 text-control">
          <span aria-hidden className="size-2 flex-none rounded-full bg-faint" />
          Two-step sign-in is off
        </p>
        <p className="text-sm text-muted">
          You&apos;ll need an authenticator app, such as Google Authenticator, Microsoft Authenticator, Aegis or your password
          manager. It works offline, and nothing about you goes anywhere.
        </p>
        <Button onClick={start} disabled={pending}>
          Set up two-step sign-in
        </Button>
      </Card>
    );
  }

  return (
    <Card className="flex flex-col gap-5">
      <ol aria-label="Set up two-step sign-in" className="flex list-decimal flex-col gap-4 pl-5 text-sm">
        <li className="flex flex-col gap-3">
          <span>In your authenticator app, add an account and scan this code.</span>
          <QrCode text={setup.url} />
          <span className="text-meta text-muted">
            On this phone?{" "}
            <a href={setup.url} className="underline underline-offset-2 hover:text-ink">
              Open it in your authenticator app
            </a>
            . Or type this key:{" "}
            <code aria-label="Setup key" className="font-mono text-label tracking-wider break-all text-ink">
              {setup.key.match(/.{1,4}/g)?.join(" ")}
            </code>
          </span>
        </li>
        <li>
          <form onSubmit={confirm} noValidate className="flex flex-wrap items-end gap-3">
            <Input
              label="Type the 6-digit code it shows"
              inputMode="numeric"
              autoComplete="one-time-code"
              value={code}
              error={error ?? undefined}
              onChange={(event) => {
                setCode(event.target.value);
                setError(null);
              }}
              inputClassName="font-mono tracking-[0.15em]"
              className="w-48"
            />
            <Input
              label="Your hunt password"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(event) => {
                setPassword(event.target.value);
                setError(null);
              }}
              className="w-56"
            />
            <Button type="submit" disabled={pending || code.trim().length < 6 || !password}>
              Turn on
            </Button>
          </form>
        </li>
      </ol>
    </Card>
  );
}

/** The QR code an authenticator app scans: dark squares on white, whatever the colour scheme. */
function QrCode({ text }: { text: string }) {
  const path = useMemo(() => {
    const { data } = encode(text, { ecc: "M", border: 2 });
    let d = "";
    data.forEach((row, y) => row.forEach((dark, x) => dark && (d += `M${x} ${y}h1v1h-1z`)));
    return { d, size: data.length };
  }, [text]);
  return (
    <svg role="img" aria-label="QR code for your authenticator app" viewBox={`0 0 ${path.size} ${path.size}`} width={192} height={192} shapeRendering="crispEdges" className="rounded-control">
      <rect width={path.size} height={path.size} fill="#fff" />
      <path d={path.d} fill="#000" />
    </svg>
  );
}

function RecoveryCodes({ codes, onDone }: { codes: string[]; onDone: () => void }) {
  const router = useRouter();
  const text = `hunt recovery codes. Each works once, instead of the code from your app.\n\n${codes.join("\n")}\n`;
  const download = () => {
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([text], { type: "text/plain" }));
    link.download = "hunt-recovery-codes.txt";
    link.click();
    URL.revokeObjectURL(link.href);
  };
  return (
    <Card className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h3 className="text-control font-medium">Your recovery codes</h3>
        <p className="text-sm text-muted">
          If you lose your phone, each of these signs you in once instead of a code. Keep them somewhere safe, away from your phone,
          such as your password manager. They&apos;re shown only now.
        </p>
      </div>
      <ul aria-label="Recovery codes" className="grid grid-cols-2 gap-x-6 gap-y-1.5 self-start font-mono text-control sm:grid-cols-[repeat(2,max-content)]">
        {codes.map((code) => (
          <li key={code}>{code}</li>
        ))}
      </ul>
      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" size="sm" onClick={async () => toast((await copyText(text)) ? "Copied the recovery codes." : "That didn't copy. Write them down instead.")}>
          Copy
        </Button>
        <Button variant="secondary" size="sm" onClick={download}>
          Download
        </Button>
        <Button
          size="sm"
          onClick={() => {
            onDone();
            router.refresh();
          }}
        >
          I&apos;ve saved them
        </Button>
      </div>
    </Card>
  );
}

function TwoStepOn({ since, recoveryLeft, onNewCodes }: { since: string; recoveryLeft: number; onNewCodes: (codes: string[]) => void }) {
  const router = useRouter();
  const [asking, setAsking] = useState<"codes" | "off" | null>(null);
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useSafeTransition();

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!asking || pending) return;
    startTransition(async () => {
      if (asking === "codes") {
        const result = await newRecoveryCodes({ password });
        if (!result.ok) return setError(result.error);
        onNewCodes(result.data.codes);
      } else {
        const result = await stopTwoStep({ password });
        if (!result.ok) return setError(result.error);
        toastResult(result);
        router.refresh();
      }
      setAsking(null);
      setPassword("");
    });
  };

  const ask = (what: "codes" | "off") => {
    setAsking(what);
    setPassword("");
    setError(null);
  };

  const day = new Date(since);
  return (
    <Card className="flex flex-col gap-4">
      <p role="status" className="flex items-center gap-2 text-control">
        <span aria-hidden className="size-2 flex-none rounded-full bg-success" />
        Two-step sign-in is on
        {!Number.isNaN(day.getTime()) && <span className="text-muted"> since {day.toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" })}</span>}
      </p>
      <p className={recoveryLeft < 3 ? "text-sm text-warning" : "text-sm text-muted"}>
        {recoveryLeft} recovery {recoveryLeft === 1 ? "code" : "codes"} left.{recoveryLeft < 3 && " Make new ones before you run out."}
      </p>
      {asking ? (
        <form onSubmit={submit} noValidate className="flex flex-wrap items-end gap-3 border-t border-line pt-4">
          <Input
            label={asking === "codes" ? "Your password, to make new codes" : "Your password, to turn it off"}
            type="password"
            autoComplete="current-password"
            autoFocus
            value={password}
            error={error ?? undefined}
            onChange={(event) => {
              setPassword(event.target.value);
              setError(null);
            }}
            className="w-64"
          />
          <Button type="submit" variant={asking === "off" ? "danger" : "primary"} disabled={pending || !password}>
            {asking === "codes" ? "Make new codes" : "Turn off"}
          </Button>
          <Button variant="text" onClick={() => setAsking(null)}>
            Cancel
          </Button>
        </form>
      ) : (
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" size="sm" onClick={() => ask("codes")}>
            Make new recovery codes
          </Button>
          <Button variant="danger-outline" size="sm" onClick={() => ask("off")}>
            Turn off two-step sign-in
          </Button>
        </div>
      )}
      <p className="text-meta text-muted">
        Lost your phone and your recovery codes? On the sign-in page, choose &ldquo;Forgot your password?&rdquo;: choosing a new password there turns
        two-step sign-in off too.
      </p>
    </Card>
  );
}
