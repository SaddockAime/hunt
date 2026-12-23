"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { toast, toastResult } from "@/components/toast";
import type { AiErrorKind } from "@/lib/ai/errors";
import { AI_CHOICES, AI_PRIORITIES, aiChoice, choiceForKey, type AiChoice, type AiChoiceId, type AiPriority } from "@/lib/setup/ai-choices";

import { saveAiProvider } from "../../(app)/settings/actions";
import { connectAi, findLocalAi } from "./actions";
import { ChoiceCards } from "./choice-cards";
import { InstructionList } from "./instruction-list";

/** What the step starts from: the AI in effect, if it works. */
export type AiStepView = { usable: boolean; name: string; model: string; choice: AiChoiceId | null; fromEnv: boolean };

type Status =
  | { state: "idle" }
  | { state: "checking" }
  | { state: "connected"; model: string; seconds: number }
  | { state: "failed"; kind: AiErrorKind; message: string }
  | { state: "found"; baseUrl: string; models: string[]; model: string | null }
  | { state: "missing" };

/** What to try next after a failed check, in plain words. */
function hint(kind: AiErrorKind, choice: AiChoice): ReactNode {
  switch (kind) {
    case "auth":
      return `Check that you copied the whole key, with nothing before or after it. If it still fails, make a new key and paste that.${choice.id === "anthropic" ? " Claude's key needs a workspace: the default one is fine." : ""}`;
    case "rate-limited":
      return "This usually means there's no credit on the account yet. Add some, wait a minute, and check again.";
    case "quota":
      return "The key is saved, so once there's credit on the account, check again; there's no need to paste it a second time.";
    case "unreachable":
      return `hunt couldn't reach ${choice.name}. Check that this server is online, then try again.`;
    case "model":
      // The key is saved before the models are checked, so Settings lists what the account has (public PR 108).
      return (
        <>
          Your account may not have access to them yet: new accounts sometimes wait a little, so try again later. Or choose a model your account has in{" "}
          <Link href="/settings?section=ai" className="font-medium underline underline-offset-2">
            Settings → AI provider
          </Link>
          , where your key is already saved.
        </>
      );
    default:
      return null;
  }
}

/**
 * The guide's AI step (E21-2): what matters most, then one or two choices
 * for it, then that choice's steps, its key and a check that says in plain
 * words what went wrong. Local ones are found on this computer instead.
 */
export function AiStep({ current }: { current: AiStepView }) {
  const router = useRouter();
  const [changing, setChanging] = useState(!current.usable);
  const [priority, setPriority] = useState<AiPriority | null>(current.choice ? aiChoice(current.choice).priority : null);
  const [choiceId, setChoiceId] = useState<AiChoiceId | null>(current.choice);
  // hunt: a key pasted at the top, handed to the choice it's for.
  const [pasted, setPasted] = useState<{ id: AiChoiceId; key: string; at: number } | null>(null);
  const choices = AI_CHOICES.filter((choice) => choice.priority === priority);

  const usePastedKey = (key: string): string | null => {
    const id = choiceForKey(key);
    if (!id) return "hunt can't tell which company this key is from. Pick the company below, and paste it there.";
    setPriority(aiChoice(id).priority);
    setChoiceId(id);
    setPasted({ id, key: key.trim(), at: Date.now() });
    return null;
  };

  if (!changing) {
    return (
      <Card className="flex flex-col items-start gap-3">
        <p className="text-sm">
          hunt already writes with <strong className="font-medium">{current.name}</strong>
          {current.model && (
            <>
              , using <span className="font-mono text-[13px]">{current.model}</span>
            </>
          )}
          .{current.fromEnv && " It's set on the server, in DOSSIER_AI_PROVIDER."}
        </p>
        <Button variant="secondary" size="sm" onClick={() => setChanging(true)}>
          Choose another
        </Button>
      </Card>
    );
  }

  return (
    <div className="flex flex-col gap-8">
      <PasteKey onKey={usePastedKey} />

      <section className="flex flex-col gap-3">
        <h2 className="text-lead font-medium">Or: what matters most to you?</h2>
        <ChoiceCards
          label="What matters most to you?"
          options={AI_PRIORITIES}
          value={priority}
          onChange={(next) => {
            setPriority(next);
            setChoiceId(AI_CHOICES.find((choice) => choice.priority === next)?.id ?? null);
          }}
        />
      </section>

      {priority && (
        <section className="flex flex-col gap-3">
          <h2 className="text-lead font-medium">Pick one</h2>
          <ChoiceCards
            label="Pick an AI"
            options={choices.map((choice) => ({ value: choice.id, name: choice.name, description: choice.about }))}
            value={choiceId}
            onChange={setChoiceId}
          />
          {priority === "other" && (
            <p className="text-sm text-muted">
              Have an AI server of your own, or another company&apos;s address? Enter it in{" "}
              <Link href="/settings?section=ai" className="font-medium text-ink underline underline-offset-2">
                Settings → AI provider
              </Link>
              .
            </p>
          )}
        </section>
      )}

      {choiceId && (
        <ChoicePanel
          key={`${choiceId}-${pasted?.id === choiceId ? pasted.at : 0}`}
          choice={aiChoice(choiceId)}
          initialKey={pasted?.id === choiceId ? pasted.key : ""}
          onConnected={() => router.refresh()}
        />
      )}
    </div>
  );
}

/**
 * hunt: paste whatever key you have; the key's start says whose it is
 * (choiceForKey), and its choice opens with the key filled in.
 */
function PasteKey({ onKey }: { onKey: (key: string) => string | null }) {
  const [key, setKey] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  return (
    <Card className="flex flex-col gap-3">
      <div className="flex flex-col gap-1">
        <h2 className="text-lead font-medium">Already have a key from an AI company?</h2>
        <p className="text-sm text-muted">
          A key (an “API key”) is a long code an AI company gives you so that apps like hunt can use your account. Paste it here: hunt works out
          which company it&apos;s from (Claude, OpenAI, Gemini, Groq or OpenRouter) and sets the rest up for you.
        </p>
      </div>
      <form
        className="flex flex-wrap items-end gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          if (!key.trim()) return setProblem("Paste your key first.");
          setProblem(onKey(key));
        }}
      >
        <div className="min-w-[260px] flex-1">
          <Input
            label="API key"
            type="password"
            autoComplete="off"
            placeholder="Paste it here"
            value={key}
            onChange={(event) => {
              setKey(event.target.value);
              setProblem(null);
            }}
          />
        </div>
        <Button type="submit" variant="secondary">
          Use this key
        </Button>
      </form>
      {problem && (
        <p role="alert" className="text-sm text-warning">
          {problem}
        </p>
      )}
    </Card>
  );
}

function ChoicePanel({ choice, initialKey = "", onConnected }: { choice: AiChoice; initialKey?: string; onConnected: () => void }) {
  const [key, setKey] = useState(initialKey);
  const [status, setStatus] = useState<Status>({ state: "idle" });
  // hunt: a free plan's warning is ticked before its key is checked.
  const [understood, setUnderstood] = useState(false);
  const local = choice.key === null;
  const blocked = Boolean(choice.warning) && !understood;

  const check = async () => {
    if (blocked) return;
    setStatus({ state: "checking" });
    try {
      if (local) {
        const result = toastResult(await findLocalAi({ choice: choice.id as "lmstudio" | "ollama" }));
        if (!result.ok) return setStatus({ state: "idle" });
        setStatus(result.data.found ? { state: "found", ...result.data } : { state: "missing" });
        if (result.data.found && result.data.model) onConnected();
        return;
      }
      const result = toastResult(await connectAi({ choice: choice.id, key: key.trim() || undefined }));
      if (!result.ok) return setStatus({ state: "idle" });
      if (result.data.connected) {
        setKey("");
        setStatus({ state: "connected", model: result.data.model, seconds: result.data.seconds });
        onConnected();
      } else {
        setStatus({ state: "failed", kind: result.data.kind, message: result.data.message });
      }
    } catch {
      // A dropped connection: "Checking…" must not stay on the button for good.
      setStatus({ state: "idle" });
      toast("Couldn't reach hunt to check it. Check your connection and try again.");
    }
  };

  // A pasted key that needs no warning is checked straight away.
  const autoChecked = useRef(false);
  useEffect(() => {
    if (initialKey && !choice.warning && !autoChecked.current) {
      autoChecked.current = true;
      void check();
    }
    // Once, for the key it opened with.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const chooseModel = async (model: string) => {
    if (status.state !== "found") return;
    setStatus({ ...status, model });
    if (toastResult(await saveAiProvider({ provider: choice.provider, baseUrl: status.baseUrl, model })).ok) onConnected();
  };

  return (
    <Card className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h2 className="font-serif text-section">{choice.name}</h2>
        <p className="text-sm text-muted">{choice.about}</p>
      </div>
      <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-[140px_1fr]">
        <dt className="font-medium">What it costs</dt>
        <dd className="text-pretty text-muted">{choice.cost}</dd>
        {choice.needs && (
          <>
            <dt className="font-medium">Your computer</dt>
            <dd className="text-pretty text-muted">{choice.needs}</dd>
          </>
        )}
        <dt className="font-medium">Your data</dt>
        <dd className="text-pretty text-muted">{choice.data}</dd>
      </dl>
      {choice.warning && (
        <div role="note" className="flex flex-col gap-3 rounded-card bg-warning-surface px-4 py-3 text-sm text-warning">
          <p>
            <strong className="font-medium">Before you choose a free plan:</strong> {choice.warning}
          </p>
          <Checkbox label="I understand, and I want to use it" checked={understood} onChange={(event) => setUnderstood(event.target.checked)} />
        </div>
      )}
      <InstructionList steps={choice.steps} label={`Setting up ${choice.name}`} />

      <form
        className="flex flex-col gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          if (status.state !== "checking") void check();
        }}
      >
        {choice.key && (
          <Input
            label={choice.key.label}
            type="password"
            autoComplete="off"
            placeholder={choice.key.startsWith ? `Starts with ${choice.key.startsWith}` : "Paste it here"}
            hint="Stored encrypted on your server, and never shown again."
            value={key}
            onChange={(event) => setKey(event.target.value)}
          />
        )}
        <Button type="submit" className="self-start" aria-disabled={status.state === "checking" || blocked || undefined}>
          {status.state === "checking" ? (local ? "Looking…" : "Checking…") : local ? `Find ${choice.name}` : "Check it"}
        </Button>
      </form>

      <div role="status" className="text-sm empty:hidden">
        {status.state === "connected" && (
          <p className="text-success">
            It works: {choice.name} answered in {status.seconds} seconds, with <span className="font-mono text-[13px]">{status.model}</span>.
          </p>
        )}
        {status.state === "failed" && (
          <div className="flex flex-col gap-1.5 rounded-card bg-warning-surface px-4 py-3 text-warning">
            <p className="font-medium">{status.message}</p>
            {hint(status.kind, choice) && <p>{hint(status.kind, choice)}</p>}
          </div>
        )}
        {status.state === "missing" && (
          <div className="flex flex-col gap-1.5 rounded-card bg-warning-surface px-4 py-3 text-warning">
            <p className="font-medium">hunt couldn&apos;t find {choice.name}.</p>
            <p>
              Check that it&apos;s running{choice.id === "lmstudio" ? ", with its server switched on in the Developer tab" : ""}, then try again. If hunt runs on a
              server rather than this computer, it can&apos;t reach {choice.name} here: pick another option, or see the wiki to run a model on the server.
            </p>
          </div>
        )}
        {status.state === "found" &&
          (status.models.length === 0 ? (
            <p className="rounded-card bg-warning-surface px-4 py-3 text-warning">
              Found {choice.name}, but it has no models yet. Download one, then press Find again.
            </p>
          ) : (
            <div className="flex flex-col gap-3">
              <p className="text-success">Found {choice.name}. hunt will write with the model below.</p>
              <Select label="Model" value={status.model ?? ""} onChange={(event) => void chooseModel(event.target.value)} className="max-w-[420px]">
                {status.models.map((model) => (
                  <option key={model} value={model}>
                    {model}
                  </option>
                ))}
              </Select>
            </div>
          ))}
      </div>

      <a href={choice.help} target="_blank" rel="noopener noreferrer" className="self-start text-meta text-muted underline underline-offset-2 hover:text-ink">
        {choice.help.includes("/wiki") ? "More help on the wiki" : `${choice.name.replace(/ \(free\)$/, "")}'s terms and privacy`}{" "}
        <span className="sr-only">(opens in a new tab)</span>
      </a>
    </Card>
  );
}
