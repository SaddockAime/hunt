"use client";

import Link from "next/link";
import { useState } from "react";

import { connectAi } from "@/app/(app)/settings/actions";
import { InstructionList } from "@/components/instruction-list";
import { toastResult } from "@/components/toast";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { callAction } from "@/lib/call-action";
import { AI_CHOICES, aiChoice, choiceForKey } from "@/lib/setup/ai-choices";

const FREE = AI_CHOICES.filter((choice) => choice.warning);
const UNKNOWN_KEY = "hunt can't tell which company this key is from. Set it up in Settings → AI key instead.";

/**
 * One box for an AI key: the key's start says whose it is, a free plan shows
 * what it may do with what's sent, and it's checked before it's relied on.
 * With how to get a free one for those who have none.
 */
export function AiKeyBox({ onConnected }: { onConnected: () => void }) {
  const [key, setKey] = useState("");
  const [understood, setUnderstood] = useState(false);
  const [checking, setChecking] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const id = choiceForKey(key);
  const choice = id ? aiChoice(id) : null;
  const blocked = Boolean(choice?.warning) && !understood;

  const check = async () => {
    if (checking || blocked) return;
    if (!choice) return setProblem(key.trim() ? UNKNOWN_KEY : "Paste your key first.");
    setChecking(true);
    setProblem(null);
    const result = toastResult(await callAction(() => connectAi({ choice: choice.id, key })));
    setChecking(false);
    if (!result.ok) return;
    if (!result.data.connected) return setProblem(result.data.message);
    setKey("");
    onConnected();
  };

  return (
    <div className="flex w-full flex-col gap-4 text-left">
      <p className="text-sm text-muted">
        Tailoring uses an AI with your own key: a long code from an AI company that lets hunt use your account there. It&apos;s stored encrypted and never
        shown again.
      </p>
      <form
        className="flex flex-col gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          void check();
        }}
      >
        <Input
          label="AI key"
          type="password"
          autoComplete="off"
          placeholder="Paste it here"
          value={key}
          onChange={(event) => {
            setKey(event.target.value);
            setProblem(null);
          }}
        />
        {choice?.warning && (
          <div role="note" className="flex flex-col gap-3 rounded-card bg-warning-surface px-4 py-3 text-sm text-warning">
            <p>
              <strong className="font-medium">Before you use a free plan:</strong> {choice.warning}
            </p>
            <Checkbox label="I understand, and I want to use it" checked={understood} onChange={(event) => setUnderstood(event.target.checked)} />
          </div>
        )}
        <Button type="submit" className="self-start" aria-disabled={checking || blocked || undefined}>
          {checking ? "Checking…" : "Use this key"}
        </Button>
      </form>
      {problem && (
        <p role="alert" className="rounded-card bg-warning-surface px-4 py-3 text-sm text-warning">
          {problem}
        </p>
      )}
      {FREE.map((free) => (
        <details key={free.id} className="text-sm">
          <summary className="cursor-pointer font-medium">No key? Get one from {free.name.replace(" (free)", "")}, free</summary>
          <div className="mt-3">
            <InstructionList steps={free.steps} label={`Getting a ${free.key.label}`} />
          </div>
        </details>
      ))}
      <Link href="/settings?section=ai" className="self-start text-meta text-muted underline underline-offset-2 hover:text-ink">
        Another company or server
      </Link>
    </div>
  );
}
