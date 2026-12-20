"use client";

import { Link2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useState } from "react";

import { toast, toastResult } from "@/components/toast";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Textarea } from "@/components/ui/textarea";
import { Tone } from "@/generated/prisma/enums";
import { useSafeTransition } from "@/hooks/use-safe-transition";
import { DOCUMENT_LANGUAGES } from "@/lib/document-language";
import { DOCUMENTS_TO_WRITE, type DocumentsToWrite } from "@/lib/settings";
import { TONES } from "@/lib/tones";

import { fetchPostingText } from "../new/actions";
import { startDocumentSet, startDocumentSetWithoutAi } from "./actions";

const WRITE_LABELS: Record<DocumentsToWrite, string> = { both: "Resume and letter", resume: "Resume", letter: "Cover letter" };
const WRITE_OPTIONS = DOCUMENTS_TO_WRITE.map((value) => ({ value, label: WRITE_LABELS[value] }));
const TONE_OPTIONS = Object.values(Tone).map((tone) => ({ value: tone, label: TONES[tone].label }));
const row = "grid grid-cols-1 items-center gap-x-6 gap-y-2 sm:grid-cols-[150px_1fr]";

/**
 * "Make a set": the kind of role, and optionally a description of it, then
 * how to write it. With an AI provider the set is written on the server; with
 * none, it's the base resume and the letter template, filled in. Either way it
 * opens as soon as it's made, and nothing is sent.
 */
export function NewSetForm({
  profiles,
  defaultProfileId,
  defaultTone,
  defaultWrite,
  docLanguage,
  template,
  aiReady,
  onCancel,
}: {
  profiles: readonly { id: string; name: string }[];
  defaultProfileId: string;
  defaultTone: Tone;
  defaultWrite: DocumentsToWrite;
  docLanguage: string | null;
  template: string;
  aiReady: boolean;
  onCancel?: () => void;
}) {
  const router = useRouter();
  const [pending, startTransition] = useSafeTransition();
  const [role, setRole] = useState("");
  const [company, setCompany] = useState("");
  const [description, setDescription] = useState("");
  const [link, setLink] = useState("");
  const [profileId, setProfileId] = useState(profiles.some((profile) => profile.id === defaultProfileId) ? defaultProfileId : profiles[0]?.id);
  const [write, setWrite] = useState<DocumentsToWrite>(defaultWrite);
  const [tone, setTone] = useState<Tone>(defaultTone);
  const [language, setLanguage] = useState("");
  const [note, setNote] = useState("");
  const [fetching, setFetching] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const heading = useId();
  const writeId = useId();
  const toneId = useId();
  const toneHint = useId();
  const languageId = useId();
  const profileSelect = useId();

  const ready = role.trim() !== "" || description.trim() !== "";
  const fallback = docLanguage ?? "The description's, or English";

  const fetchDescription = async () => {
    setFetching(true);
    setProblem(null);
    try {
      const result = await fetchPostingText({ link });
      if (!result.ok) return setProblem(result.error);
      setDescription(result.data.text);
      setLink(result.data.url);
    } finally {
      setFetching(false);
    }
  };

  const make = () =>
    startTransition(async () => {
      if (!ready) return void toast("Say what kind of role it's for, or paste a description of it.");
      const result = toastResult(
        aiReady
          ? await startDocumentSet({ profileId, role, company, description, link, tone, language, note, write })
          : await startDocumentSetWithoutAi({ profileId, role, company, description, template }),
      );
      if (result.ok) router.push(`/documents/${result.data}`);
    });

  return (
    <section aria-labelledby={heading} className="flex flex-col gap-5 rounded-panel border border-line-card bg-card px-6 py-5">
      <div className="flex flex-col gap-1">
        <h2 id={heading} className="font-serif text-section">
          Make a set
        </h2>
        <p className="text-meta text-muted">
          Written only from your profile and what you tell it here. With no description, nothing is matched against a posting, so it&apos;s your own facts, led by what suits the role.
        </p>
      </div>

      <Input
        label="What kind of role?"
        placeholder="e.g. Programme officer, health, Kigali"
        value={role}
        onChange={(event) => setRole(event.target.value)}
        maxLength={200}
      />
      <Input
        label="For one employer? (optional)"
        hint="Leave it empty for documents you can use anywhere. The letter is then addressed to the hiring team."
        value={company}
        onChange={(event) => setCompany(event.target.value)}
        maxLength={200}
      />

      <div className="flex flex-col rounded-[14px] border border-line-input bg-input">
        <textarea
          aria-label="Description of the role"
          value={description}
          onChange={(event) => setDescription(event.target.value)}
          placeholder="Optional: paste a posting or a description of the role. Then hunt reads what it asks for and writes toward it."
          className="min-h-[140px] resize-y rounded-t-[14px] bg-transparent px-5 py-4 text-[15px] leading-relaxed text-ink placeholder:text-muted focus-visible:-outline-offset-2"
        />
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-line px-4 py-3">
          <label className="flex min-w-[220px] flex-1 items-center gap-2 text-muted">
            <Link2 size={15} aria-hidden="true" className="flex-none" />
            <span className="sr-only">Link to the description</span>
            <input
              type="url"
              inputMode="url"
              value={link}
              onChange={(event) => setLink(event.target.value)}
              placeholder="Or a link to it · optional"
              className="min-w-0 flex-1 bg-transparent py-1 text-sm text-ink placeholder:text-muted"
            />
          </label>
          {link.trim() && (
            <Button variant="text" size="sm" aria-disabled={fetching || undefined} onClick={() => !fetching && void fetchDescription()}>
              {fetching ? "Fetching…" : "Fetch"}
            </Button>
          )}
        </div>
      </div>
      {problem && (
        <p role="alert" className="text-[13px] text-ink">
          {problem} Open the page, copy its text and paste it in the box above.
        </p>
      )}

      {aiReady ? (
        <div className="flex flex-col gap-5 border-t border-line pt-5">
          {profiles.length > 1 && (
            <div className={row}>
              <label htmlFor={profileSelect} className="text-[13.5px] text-muted">
                Write from
              </label>
              <select
                id={profileSelect}
                value={profileId}
                onChange={(event) => setProfileId(event.target.value)}
                className="h-9 max-w-[260px] rounded-control border border-line-control bg-input px-2.5 text-sm text-ink"
              >
                {profiles.map((entry) => (
                  <option key={entry.id} value={entry.id}>
                    {entry.name}
                  </option>
                ))}
              </select>
            </div>
          )}
          <div className={row}>
            <span id={writeId} className="text-[13.5px] text-muted">
              Write
            </span>
            <SegmentedControl aria-labelledby={writeId} options={WRITE_OPTIONS} value={write} onValueChange={setWrite} />
          </div>
          {write !== "resume" && (
            <div className={row}>
              <span id={toneId} className="text-[13.5px] text-muted">
                Letter&apos;s tone
              </span>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                <SegmentedControl aria-labelledby={toneId} aria-describedby={toneHint} options={TONE_OPTIONS} value={tone} onValueChange={setTone} />
                <span id={toneHint} className="text-meta text-muted">
                  {TONES[tone].description}
                </span>
              </div>
            </div>
          )}
          <div className={row}>
            <label htmlFor={languageId} className="text-[13.5px] text-muted">
              Language
            </label>
            <select
              id={languageId}
              value={language}
              onChange={(event) => setLanguage(event.target.value)}
              className="h-9 max-w-[300px] rounded-control border border-line-control bg-input px-2.5 text-sm text-ink"
            >
              <option value="">{fallback}</option>
              {DOCUMENT_LANGUAGES.map((entry) => (
                <option key={entry.name} value={entry.name}>
                  {entry.name}
                </option>
              ))}
            </select>
          </div>
          <Textarea
            label="Anything I should know?"
            hint="Kept with this set as a fact for the AI."
            rows={3}
            placeholder="e.g. I'd like to move toward programme management, and I speak Kinyarwanda and French."
            value={note}
            onChange={(event) => setNote(event.target.value)}
          />
        </div>
      ) : (
        <p className="border-t border-line pt-4 text-[13.5px] text-muted">
          No AI provider is set up, so this makes your base resume and your cover letter template, filled in for this role. To have them written for the role,{" "}
          <Link href="/settings" className="underline underline-offset-2">
            choose a provider in Settings
          </Link>
          .
        </p>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <Button aria-disabled={pending || !ready || undefined} onClick={() => !pending && make()}>
          {pending ? "Starting…" : aiReady ? (write === "both" ? "Write resume and letter" : write === "resume" ? "Write the resume" : "Write the letter") : "Make them without AI"}
        </Button>
        {onCancel && (
          <Button variant="text" onClick={onCancel}>
            Cancel
          </Button>
        )}
        <span className="text-meta text-muted">Nothing is sent.</span>
      </div>
    </section>
  );
}
