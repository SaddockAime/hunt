"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";

import { choosePassword } from "@/app/first-run/actions";
import { askForResetCode, resetPassword } from "@/app/reset-password/actions";
import { Commands } from "@/components/commands";
import { Button } from "@/components/ui/button";
import { controlClassName } from "@/components/ui/field";
import { useSafeTransition } from "@/hooks/use-safe-transition";
import { cn } from "@/lib/cn";

/**
 * hunt: a password chosen with a code from hunt's data folder
 * (owner-code.ts). The first run's code is there already; "Forgot your
 * password?" makes one first, on request.
 */
export function OwnerCodeForm({
  purpose,
  fileName,
  command,
  minutes,
  minLength,
  twoStepOn = false,
  initialCode = "",
}: {
  purpose: "setup" | "reset";
  /** The file the code is in, in hunt's data folder. */
  fileName: string;
  /** What shows the code in Docker; null without Docker, where you open the file. */
  command: string | null;
  /** How long a reset code works. */
  minutes?: number;
  minLength: number;
  /** Whether choosing a new password turns two-step sign-in off, which the form says. */
  twoStepOn?: boolean;
  /** The code from the link ./hunt.sh opens. */
  initialCode?: string;
}) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [made, setMade] = useState(purpose === "setup");
  const [code, setCode] = useState(initialCode);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [visible, setVisible] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useSafeTransition();

  function makeCode() {
    if (pending) return;
    startTransition(async () => {
      const result = await askForResetCode({});
      if (!result.ok) return setError(result.error);
      setError(null);
      setMade(true);
    });
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (pending) return;
    if (!code.trim()) return setError(`Enter the code from ${fileName}.`);
    if (password.length < minLength) return setError(`Use at least ${minLength} characters.`);
    if (password !== confirm) return setError("The two passwords aren't the same.");
    startTransition(async () => {
      const result = await (purpose === "setup" ? choosePassword : resetPassword)({ code, password, confirm });
      if (!result.ok) {
        setError(result.error);
        input.current?.focus();
        return;
      }
      router.replace(result.data.redirectTo);
    });
  }

  const errorLine = error && (
    <p id="owner-code-error" role="alert" className="text-meta text-error">
      {error}
    </p>
  );

  if (!made) {
    return (
      <div className="flex flex-col gap-5">
        <div className="flex flex-col gap-1.5">
          <h1 className="font-serif text-[28px] leading-[1.15] tracking-[-0.01em]">Forgot your password?</h1>
          <p className="text-sm leading-[1.6] text-pretty text-muted">
            hunt puts a one-time code on the computer it runs on. Only someone who can open hunt&apos;s files there can read it, so nobody else can use
            it to change your password.
          </p>
        </div>
        {errorLine}
        <Button size="lg" onClick={makeCode} disabled={pending}>
          {pending ? "Making the code…" : "Make a reset code"}
        </Button>
      </div>
    );
  }

  const field = (id: string, label: string, value: string, set: (value: string) => void, options: { autoFocus?: boolean; secret?: boolean } = {}) => (
    <div className="flex flex-col gap-[7px]">
      <label htmlFor={id} className="text-label text-muted">
        {label}
      </label>
      <input
        ref={options.autoFocus ? input : undefined}
        id={id}
        type={options.secret && !visible ? "password" : "text"}
        autoComplete={options.secret ? "new-password" : "one-time-code"}
        autoCapitalize={options.secret ? undefined : "characters"}
        spellCheck={false}
        autoFocus={options.autoFocus}
        value={value}
        onChange={(event) => {
          set(event.target.value);
          setError(null);
        }}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? "owner-code-error" : undefined}
        className={cn(controlClassName, "h-10 px-3", !options.secret && "font-mono tracking-[0.08em]")}
      />
    </div>
  );

  const fileCode = <code className="font-mono text-label">{fileName}</code>;
  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-5">
      <div className="flex flex-col gap-2 text-sm leading-[1.6] text-pretty">
        <h1 className="font-serif text-[28px] leading-[1.15] tracking-[-0.01em]">{purpose === "setup" ? "Choose your password" : "Enter the code"}</h1>
        {purpose === "setup" && <p className="text-muted">To show this is your copy of hunt, enter its setup code.</p>}
        {initialCode ? (
          <p className="text-muted">The code is filled in for you already: just choose a password you&apos;ll remember.</p>
        ) : command ? (
          <>
            <p className="text-muted">On the computer hunt runs on, run this to see the code:</p>
            <Commands label={purpose === "setup" ? "Show the setup code" : "Show the reset code"} lines={[command]} />
            <p className="text-meta text-muted">
              Not using Docker Compose? The code is also in the file {fileCode} in hunt&apos;s data folder (<code className="font-mono text-label">/data</code> in the container)
              {purpose === "setup" && ", and in the server's log, on the line that starts with “First run”"}.
            </p>
          </>
        ) : (
          <p className="text-muted">
            {purpose === "setup" && "The easiest place to find it is the window where you started hunt: it shows the code there. "}
            Or open the file {fileCode} in hunt&apos;s data folder: the <code className="font-mono text-label">DOSSIER_DATA_DIR</code> in{" "}
            <code className="font-mono text-label">.env</code> (<code className="font-mono text-label">data-local</code> if you followed the README).
          </p>
        )}
        {purpose === "reset" && <p className="text-meta text-muted">The code works once, for {minutes} minutes.</p>}
      </div>
      {field("code", purpose === "setup" ? "Setup code" : "Code", code, setCode, { autoFocus: !initialCode })}
      {field(
        "password",
        purpose === "setup" ? "Password" : "New password",
        password,
        setPassword,
        { secret: true, autoFocus: Boolean(initialCode) },
      )}
      {field("confirm", "The same password again", confirm, setConfirm, { secret: true })}
      <button type="button" onClick={() => setVisible((shown) => !shown)} className="self-start text-label text-muted underline underline-offset-3 hover:text-ink">
        {visible ? "Hide passwords" : "Show passwords"}
      </button>
      {twoStepOn && <p className="text-meta text-muted">This also turns two-step sign-in off. Turn it on again in Settings → Sign-in.</p>}
      {errorLine}
      <Button type="submit" size="lg" disabled={pending}>
        {pending ? "Saving…" : purpose === "setup" ? "Save and continue" : "Save and sign in"}
      </Button>
    </form>
  );
}
