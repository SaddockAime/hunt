"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";
import { useSafeTransition } from "@/hooks/use-safe-transition";

import { Button } from "@/components/ui/button";
import { controlClassName } from "@/components/ui/field";
import { cn } from "@/lib/cn";

import { choosePassword } from "./actions";

/** hunt: the first run's form, which chooses the sign-in password. */
export function FirstRunForm({ token, minLength }: { token: string; minLength: number }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [visible, setVisible] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useSafeTransition();

  function submit(event: FormEvent) {
    event.preventDefault();
    if (pending) return;
    if (password.length < minLength) return setError(`Use at least ${minLength} characters.`);
    if (password !== confirm) return setError("The two passwords aren't the same.");
    startTransition(async () => {
      const result = await choosePassword({ token, password, confirm });
      if (!result.ok) {
        setError(result.error);
        input.current?.focus();
        return;
      }
      router.replace(result.data.redirectTo);
    });
  }

  const field = (id: string, label: string, value: string, set: (value: string) => void, autoFocus = false) => (
    <div className="flex flex-col gap-[7px]">
      <label htmlFor={id} className="text-label text-muted">
        {label}
      </label>
      <input
        ref={autoFocus ? input : undefined}
        id={id}
        type={visible ? "text" : "password"}
        autoComplete="new-password"
        autoFocus={autoFocus}
        value={value}
        onChange={(event) => {
          set(event.target.value);
          setError(null);
        }}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? "first-run-error" : undefined}
        className={cn(controlClassName, "h-10 px-3")}
      />
    </div>
  );

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-5">
      <div className="flex flex-col gap-1.5">
        <h1 className="font-serif text-[28px] leading-[1.15] tracking-[-0.01em]">Choose your password</h1>
        <p className="text-sm text-muted">You&apos;ll sign in with it. Your profile and documents stay on this computer.</p>
      </div>
      {field("password", "Password", password, setPassword, true)}
      {field("confirm", "The same password again", confirm, setConfirm)}
      <button type="button" onClick={() => setVisible((shown) => !shown)} className="self-start text-label text-muted underline underline-offset-3 hover:text-ink">
        {visible ? "Hide passwords" : "Show passwords"}
      </button>
      {error && (
        <p id="first-run-error" role="alert" className="text-meta text-error">
          {error}
        </p>
      )}
      <Button type="submit" size="lg" disabled={pending}>
        {pending ? "Saving…" : "Save and continue"}
      </Button>
    </form>
  );
}
