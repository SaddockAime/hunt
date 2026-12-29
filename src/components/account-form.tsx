"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useSafeTransition } from "@/hooks/use-safe-transition";
import type { ActionResult } from "@/lib/action";

export type AccountField = {
  name: string;
  label: string;
  type?: "email" | "password";
  autoComplete: string;
  initial?: string;
  hint?: string;
};

/**
 * The signed-out forms around an account: the first one, sign-up and a new
 * password. The action says where to go next, or what to show instead of the
 * form.
 */
export function AccountForm({
  title,
  intro,
  fields,
  submit: submitLabel,
  hidden,
  action,
}: {
  title: string;
  intro?: ReactNode;
  fields: AccountField[];
  submit: string;
  /** Sent with the fields, unseen. */
  hidden?: Record<string, string>;
  /** A server action taking the fields by name; its schema checks them. */
  action: (values: never) => Promise<ActionResult<{ redirectTo?: string; done?: string }>>;
}) {
  const router = useRouter();
  const [values, setValues] = useState<Record<string, string>>(() => Object.fromEntries(fields.map((field) => [field.name, field.initial ?? ""])));
  const [visible, setVisible] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [pending, startTransition] = useSafeTransition();
  const firstEmpty = fields.find((field) => !field.initial)?.name;

  function submit(event: FormEvent) {
    event.preventDefault();
    if (pending) return;
    const missing = fields.find((field) => !values[field.name].trim());
    if (missing) return setError(`Fill in “${missing.label}”.`);
    startTransition(async () => {
      const result = await action({ ...hidden, ...values } as never);
      if (!result.ok) return setError(result.error);
      if (result.data.done) return setDone(result.data.done);
      router.replace(result.data.redirectTo ?? "/");
    });
  }

  return (
    <form method="post" onSubmit={submit} noValidate className="flex flex-col gap-5">
      <div className="flex flex-col gap-2 text-sm leading-[1.6] text-pretty">
        <h1 className="font-serif text-[28px] leading-[1.15] tracking-[-0.01em]">{title}</h1>
        {intro && <div className="text-muted">{intro}</div>}
      </div>
      {done ? (
        <p role="status" className="text-sm leading-[1.6] text-pretty">
          {done}
        </p>
      ) : (
        <>
          {fields.map((field) => (
            <Input
              key={field.name}
              name={field.name}
              label={field.label}
              hint={field.hint}
              type={field.type === "password" && visible ? "text" : field.type}
              autoComplete={field.autoComplete}
              autoFocus={field.name === firstEmpty}
              spellCheck={false}
              value={values[field.name]}
              onChange={(event) => {
                setValues({ ...values, [field.name]: event.target.value });
                setError(null);
              }}
            />
          ))}
          {fields.some((field) => field.type === "password") && (
            <button type="button" onClick={() => setVisible((shown) => !shown)} className="self-start text-label text-muted underline underline-offset-3 hover:text-ink">
              {visible ? "Hide passwords" : "Show passwords"}
            </button>
          )}
          {error && (
            <p role="alert" className="text-meta text-error">
              {error}
            </p>
          )}
          <Button type="submit" size="lg" disabled={pending}>
            {pending ? "One moment…" : submitLabel}
          </Button>
        </>
      )}
    </form>
  );
}
