"use client";

import { useRouter } from "next/navigation";
import { useActionState, useEffect, useRef, useState, type FormEvent } from "react";
import { useSafeTransition } from "@/hooks/use-safe-transition";

import { toastResult } from "@/components/toast";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { controlClassName } from "@/components/ui/field";
import { cn } from "@/lib/cn";

import { signIn, signInWithForm } from "./actions";
import { loginMessages } from "./messages";

/**
 * The sign-in form (PRD AUTH-1, AUTH-4). With scripts, `submit`
 * signs in and the form's own submit never happens. Before they've run, the
 * browser posts the form to `signInWithForm` instead (#187).
 */
export function LoginForm({ next }: { next?: string }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [password, setPassword] = useState("");
  const [typedEmail, setEmail] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const codeInput = useRef<HTMLInputElement>(null);
  const [visible, setVisible] = useState(false);
  const [remember, setRemember] = useState(false);
  const [posted, formAction] = useActionState(signInWithForm, null);
  const [error, setError] = useState<string | null>(posted?.error ?? null);
  const email = typedEmail ?? posted?.email ?? "";
  // Asked for once the password was right and the account has two-step sign-in.
  const [asksCode, setAsksCode] = useState(false);
  const twoStep = asksCode || posted?.error === loginMessages.needCode || posted?.error === loginMessages.wrongCode;
  const [pending, startTransition] = useSafeTransition();

  // Once the code field is on screen: it may only appear with the render that shows the error.
  useEffect(() => {
    if (error === loginMessages.needCode || error === loginMessages.wrongCode) codeInput.current?.focus();
  }, [error, twoStep]);

  function fail(message: string) {
    setError(message);
    // A code problem goes back to the code; anything else to the password.
    if (message !== loginMessages.needCode && message !== loginMessages.wrongCode) return input.current?.focus();
    setAsksCode(true);
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (pending) return;
    if (!email.trim() || !password) return fail(loginMessages.empty);

    startTransition(async () => {
      const result = await signIn({ email, password, code: twoStep ? code : undefined, remember, next });
      if (!result.ok) return fail(result.error);
      toastResult(result);
      router.replace(result.data.redirectTo);
    });
  }

  return (
    <form
      action={formAction}
      onSubmit={submit}
      noValidate
      className="flex flex-col gap-5"
    >
      {next && <input type="hidden" name="next" value={next} />}
      <div className="flex flex-col gap-1.5">
        <h1 className="font-serif text-[28px] leading-[1.15] tracking-[-0.01em]">Welcome back</h1>
        <p className="text-sm text-muted">Sign in to pick up where you left off.</p>
      </div>

      <div className="flex flex-col gap-[7px]">
        <label htmlFor="email" className="text-label text-muted">
          Email
        </label>
        <input
          id="email"
          name="email"
          type="email"
          autoComplete="username"
          autoFocus
          value={email}
          onChange={(event) => {
            setEmail(event.target.value);
            setError(null);
          }}
          className={cn(controlClassName, "h-10 px-3")}
        />
      </div>

      <div className="flex flex-col gap-[7px]">
        <div className="flex justify-between text-label text-muted">
          <label htmlFor="password">Password</label>
          <button
            type="button"
            aria-label={visible ? "Hide password" : "Show password"}
            aria-controls="password"
            onClick={() => setVisible((shown) => !shown)}
            className="underline underline-offset-3 hover:text-ink"
          >
            {visible ? "Hide" : "Show"}
          </button>
        </div>
        <input
          ref={input}
          id="password"
          name="password"
          type={visible ? "text" : "password"}
          autoComplete="current-password"
          value={password}
          onChange={(event) => {
            setPassword(event.target.value);
            setError(null);
          }}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? "password-error" : undefined}
          className={cn(controlClassName, "h-10 px-3")}
        />
        {error && (
          <p id="password-error" role="alert" className="text-meta text-error">
            {error}
          </p>
        )}
      </div>

      {twoStep && (
        <div className="flex flex-col gap-[7px]">
          <label htmlFor="code" className="text-label text-muted">
            Code from your authenticator app
          </label>
          <input
            ref={codeInput}
            id="code"
            name="code"
            inputMode="numeric"
            autoComplete="one-time-code"
            spellCheck={false}
            value={code}
            onChange={(event) => {
              setCode(event.target.value);
              setError(null);
            }}
            aria-describedby="code-hint"
            className={cn(controlClassName, "h-10 px-3 font-mono tracking-[0.15em]")}
          />
          <p id="code-hint" className="text-meta text-muted">
            6 digits, or one of your recovery codes.
          </p>
        </div>
      )}

      <Checkbox
        label="Keep me signed in for 30 days"
        name="remember"
        checked={remember}
        onChange={(event) => setRemember(event.target.checked)}
      />

      <Button type="submit" size="lg" disabled={pending}>
        {pending ? "Signing in…" : "Sign in"}
      </Button>
    </form>
  );
}
