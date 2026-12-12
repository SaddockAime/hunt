"use client";

import { useRef, useState } from "react";

import { useTrackSave } from "@/components/save-tracker";
import { toast, toastResult } from "@/components/toast";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { controlClassName } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Toggle } from "@/components/ui/toggle";
import { DocumentKind, type DateFormat, type PaperSize, type Tone } from "@/generated/prisma/enums";
import { DOCUMENT_LANGUAGES } from "@/lib/document-language";
import { cn } from "@/lib/cn";
import { FILE_NAME_TOKENS, resolveFileName } from "@/lib/file-name";
import { defaultLetterTemplate, isDefaultLetterTemplate, LETTER_BLANKS } from "@/lib/letter-template";
import { defaultFollowUpTemplate, FOLLOW_UP_BLANKS, isDefaultFollowUpTemplate, MAX_FOLLOW_UP_TEMPLATE } from "@/lib/follow-up-template";
import { DATE_FORMATS, DOCUMENTS_TO_WRITE, DOCUMENTS_TO_WRITE_LABELS, type DocumentsToWrite } from "@/lib/settings";
import { PAPER_SIZES } from "@/lib/themes";
import { TONES } from "@/lib/tones";
import { MAX_WRITING_VOICE } from "@/lib/writing/voice";
import { useAutosave } from "@/hooks/use-autosave";

import { addDocumentLanguage, updateSettings } from "./actions";
import { SettingsSectionIntro } from "./settings-screen";

export type DocumentSettings = {
  paper: PaperSize;
  dateFormat: DateFormat;
  defaultTone: Tone;
  docLanguage: string | null;
  /** The base resume's language; null is English. */
  customLanguages: string[];
  fileNamePattern: string;
  includeRefs: boolean;
  documentsToWrite: DocumentsToWrite;
  /** hunt: the follow-up message used without AI; null for the default. */
  letterTemplate: string | null;
  followUpTemplate: string | null;
  /** hunt: a sample of the user's own writing for the AI to match; null without one. */
  writingVoice: string | null;
};

const POSTING_LANGUAGE = "__posting";
const OTHER_LANGUAGE = "__other";

/**
 * Settings → Documents (E10-3, SET-6 to SET-9): the defaults for every new
 * application. Choices save at once, the file name once typing pauses.
 */
export function DocumentsSection({
  initial,
  preview,
}: {
  initial: DocumentSettings;
  /** For the file name's preview: the user's name and the latest application, or sample values. */
  preview: { name: string; company: string; role: string };
}) {
  const track = useTrackSave();
  const [settings, setSettings] = useState(initial);
  const [addingLanguage, setAddingLanguage] = useState(false);
  const [newLanguage, setNewLanguage] = useState("");
  const pattern = useRef<HTMLInputElement>(null);

  const change = (next: Partial<DocumentSettings>) => {
    const previous = settings;
    setSettings({ ...settings, ...next });
    void track(updateSettings(next)).then((result) => {
      if (!toastResult(result).ok) setSettings(previous);
    });
  };

  const { flush } = useAutosave(settings.fileNamePattern, (fileNamePattern) =>
    track(updateSettings({ fileNamePattern })),
  );

  const insertToken = (token: string) => {
    const input = pattern.current;
    const value = settings.fileNamePattern;
    const start = input?.selectionStart ?? value.length;
    const end = input?.selectionEnd ?? value.length;
    setSettings({ ...settings, fileNamePattern: value.slice(0, start) + token + value.slice(end) });
    requestAnimationFrame(() => {
      input?.focus();
      input?.setSelectionRange(start + token.length, start + token.length);
    });
  };

  const addLanguage = async () => {
    const result = toastResult(await track(addDocumentLanguage({ name: newLanguage })));
    if (!result.ok) return;
    const { language, added } = result.data;
    setSettings((current) => ({
      ...current,
      docLanguage: language,
      customLanguages: added ? [...current.customLanguages, language] : current.customLanguages,
    }));
    setAddingLanguage(false);
    setNewLanguage("");
    if (added) toast(`Added ${language}. Output quality depends on how well your model knows it.`);
  };

  const languages = [...DOCUMENT_LANGUAGES.map((language) => language.name), ...settings.customLanguages];
  const previewName = resolveFileName(settings.fileNamePattern, { ...preview, doc: DocumentKind.RESUME, date: new Date() });

  return (
    <>
      <SettingsSectionIntro title="Documents">Defaults for every new application. You can still change them per job.</SettingsSectionIntro>
      <Card padding="none" className="grid gap-x-[18px] gap-y-5 px-7 py-[26px] sm:grid-cols-2">
        <Select label="Paper size" value={settings.paper} onChange={(event) => change({ paper: event.target.value as PaperSize })}>
          {Object.entries(PAPER_SIZES).map(([value, size]) => (
            <option key={value} value={value}>
              {size.label}
            </option>
          ))}
        </Select>
        <Select label="Date format" value={settings.dateFormat} onChange={(event) => change({ dateFormat: event.target.value as DateFormat })}>
          {DATE_FORMATS.map((format) => (
            <option key={format.value} value={format.value}>
              {format.label}
            </option>
          ))}
        </Select>
        <Select label="Cover letter tone" value={settings.defaultTone} onChange={(event) => change({ defaultTone: event.target.value as Tone })}>
          {Object.entries(TONES).map(([value, tone]) => (
            <option key={value} value={value}>
              {tone.label}
            </option>
          ))}
        </Select>
        <div className="flex flex-col gap-2">
          <Select
            label="Write documents in"
            value={addingLanguage ? OTHER_LANGUAGE : (settings.docLanguage ?? POSTING_LANGUAGE)}
            onChange={(event) => {
              const value = event.target.value;
              if (value === OTHER_LANGUAGE) return setAddingLanguage(true);
              setAddingLanguage(false);
              change({ docLanguage: value === POSTING_LANGUAGE ? null : value });
            }}
          >
            <option value={POSTING_LANGUAGE}>The posting&apos;s language</option>
            {languages.map((language) => (
              <option key={language} value={language}>
                {language}
              </option>
            ))}
            <option value={OTHER_LANGUAGE}>Other language…</option>
          </Select>
          {addingLanguage && (
            <div className="flex gap-1.5">
              <Input
                aria-label="Other language"
                placeholder="e.g. Persian"
                // Picked on request, so the box takes focus.
                autoFocus
                className="min-w-0 flex-1"
                inputClassName="py-[9px]"
                value={newLanguage}
                onChange={(event) => setNewLanguage(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    void addLanguage();
                  } else if (event.key === "Escape") setAddingLanguage(false);
                }}
              />
              <Button variant="secondary" size="sm" onClick={() => void addLanguage()}>
                Add
              </Button>
            </div>
          )}
        </div>
        <Select
          label="Documents to write"
          hint="What New application writes, unless you choose there. A skipped one can be written later from the application."
          value={settings.documentsToWrite}
          onChange={(event) => change({ documentsToWrite: event.target.value as DocumentsToWrite })}
        >
          {DOCUMENTS_TO_WRITE.map((value) => (
            <option key={value} value={value}>
              {DOCUMENTS_TO_WRITE_LABELS[value]}
            </option>
          ))}
        </Select>

        <div className="flex flex-col gap-2.5 sm:col-span-2">
          <Input
            ref={pattern}
            label="PDF file name"
            inputClassName="font-mono text-[13.5px]"
            spellCheck={false}
            value={settings.fileNamePattern}
            onChange={(event) => setSettings({ ...settings, fileNamePattern: event.target.value })}
            onBlur={flush}
          />
          <span id="file-name-tokens" className="text-label text-muted">
            Click to insert
          </span>
          <div role="group" aria-labelledby="file-name-tokens" className="flex flex-wrap gap-1.5">
            {FILE_NAME_TOKENS.map(({ token, description }) => (
              <button
                key={token}
                type="button"
                title={description}
                onClick={() => insertToken(token)}
                className="flex items-baseline gap-2 rounded-control border border-line-field bg-input px-2.5 py-1.5 hover:border-line-strong"
              >
                <span className="font-mono text-label text-ink">{token}</span>{" "}
                <span className="text-xs text-muted">{description}</span>
              </button>
            ))}
          </div>
          <p className="flex flex-wrap items-baseline gap-2 text-meta text-muted">
            <span>Preview</span>
            <output className="font-mono text-label [overflow-wrap:anywhere] text-ink">{previewName}</output>
          </p>
        </div>
      </Card>

      <Card padding="none" className="flex flex-col px-7 pt-1.5 pb-2.5">
        <Toggle
          className="py-4"
          label="Include references"
          description="Add your references to resumes when a posting asks for them. Otherwise they're left out."
          checked={settings.includeRefs}
          onCheckedChange={(includeRefs) => change({ includeRefs })}
        />
      </Card>

      <WritingVoice initial={initial.writingVoice} />

      <LetterTemplate initial={initial.letterTemplate} language={settings.docLanguage} />
      <FollowUpTemplate initial={initial.followUpTemplate} language={settings.docLanguage} />
    </>
  );
}

/**
 * hunt: the cover letter that applications made without AI start from
 * ("Without AI" on New application fills in its blanks). The same template
 * as the one edited there. It saves as it's typed; the default comes back
 * with a click.
 */
function LetterTemplate({ initial, language }: { initial: string | null; language: string | null }) {
  const track = useTrackSave();
  // The default in the documents' language, where hunt has one.
  const fallback = defaultLetterTemplate(language);
  const [text, setText] = useState(initial ?? fallback);
  // The default isn't kept as the user's own, so a better default reaches them later.
  const { flush } = useAutosave(text, (value) => track(updateSettings({ letterTemplate: value.trim() && !isDefaultLetterTemplate(value) ? value : null })));
  const isDefault = text.trim() === fallback.trim();
  return (
    <Card padding="none" className="flex flex-col gap-2.5 px-7 py-[26px]">
      <label htmlFor="letter-template" className="text-[15px] font-medium text-ink">
        Cover letter template
      </label>
      <p id="letter-template-hint" className="text-meta text-muted">
        Used when you make an application without an AI provider. hunt fills in the blanks for each job, and you edit the letter before it goes anywhere. Blanks:{" "}
        {LETTER_BLANKS.map((blank, index) => (
          <span key={blank}>
            {index > 0 && ", "}
            <code className="font-mono text-label text-ink">{`{${blank}}`}</code>
          </span>
        ))}
        .
      </p>
      <textarea
        id="letter-template"
        aria-describedby="letter-template-hint"
        rows={12}
        maxLength={10_000}
        value={text}
        onChange={(event) => setText(event.target.value)}
        onBlur={flush}
        className={cn(controlClassName, "min-h-[260px] px-3 py-[9px] leading-[1.5]")}
      />
      {!isDefault && (
        <div>
          <Button variant="text" size="sm" onClick={() => setText(fallback)}>
            Back to the default letter
          </Button>
        </div>
      )}
    </Card>
  );
}

/**
 * hunt: the follow-up message for an application gone quiet, used when
 * there's no AI provider: "Draft a follow-up" fills in its blanks. It saves
 * as it's typed; the default comes back with a click.
 */
function FollowUpTemplate({ initial, language }: { initial: string | null; language: string | null }) {
  const track = useTrackSave();
  // The default in the documents' language, where hunt has one.
  const fallback = defaultFollowUpTemplate(language);
  const [text, setText] = useState(initial ?? fallback);
  // The default isn't kept as the user's own, so a better default reaches them later.
  const { flush } = useAutosave(text, (value) => track(updateSettings({ followUpTemplate: value.trim() && !isDefaultFollowUpTemplate(value) ? value : null })));
  const isDefault = text.trim() === fallback.trim();
  return (
    <Card padding="none" className="flex flex-col gap-2.5 px-7 py-[26px]">
      <label htmlFor="follow-up-template" className="text-[15px] font-medium text-ink">
        Follow-up message
      </label>
      <p id="follow-up-template-hint" className="text-meta text-muted">
        Used when you draft a follow-up without an AI provider. hunt fills in the blanks and shows you the draft; you send it yourself. Blanks:{" "}
        {FOLLOW_UP_BLANKS.map((blank, index) => (
          <span key={blank}>
            {index > 0 && ", "}
            <code className="font-mono text-label text-ink">{`{${blank}}`}</code>
          </span>
        ))}{" "}
        (the day you applied).
      </p>
      <textarea
        id="follow-up-template"
        aria-describedby="follow-up-template-hint"
        rows={9}
        maxLength={MAX_FOLLOW_UP_TEMPLATE}
        value={text}
        onChange={(event) => setText(event.target.value)}
        onBlur={flush}
        className={cn(controlClassName, "min-h-[200px] px-3 py-[9px] leading-[1.5]")}
      />
      {!isDefault && (
        <div>
          <Button variant="text" size="sm" onClick={() => setText(fallback)}>
            Back to the default
          </Button>
        </div>
      )}
    </Card>
  );
}

/**
 * hunt: "Your writing voice". A sample of the user's own writing that the AI
 * matches, so its drafts sound like them. Empty means none; it saves as it's
 * typed, and the hint says where it goes.
 */
function WritingVoice({ initial }: { initial: string | null }) {
  const track = useTrackSave();
  const [text, setText] = useState(initial ?? "");
  const { flush } = useAutosave(text, (value) => track(updateSettings({ writingVoice: value.trim() ? value : null })));
  return (
    <Card padding="none" className="flex flex-col gap-2.5 px-7 py-[26px]">
      <label htmlFor="writing-voice" className="text-[15px] font-medium text-ink">
        Your writing voice
      </label>
      <p id="writing-voice-hint" className="text-meta text-muted">
        Paste something you wrote yourself, such as a letter or an email, and the AI writes your letters and messages in your voice: your sentence length, how
        formal you are, the words you use. Its facts are never used. It goes to your AI provider with each letter or message it writes. Optional.
      </p>
      <textarea
        id="writing-voice"
        aria-describedby="writing-voice-hint"
        rows={6}
        maxLength={MAX_WRITING_VOICE}
        value={text}
        placeholder="A few paragraphs you wrote, in your own words."
        onChange={(event) => setText(event.target.value)}
        onBlur={flush}
        className={cn(controlClassName, "min-h-[140px] px-3 py-[9px] leading-[1.5] placeholder:text-muted")}
      />
      <p className="text-meta text-muted">
        {text.length.toLocaleString("en-GB")} of {MAX_WRITING_VOICE.toLocaleString("en-GB")} characters
      </p>
    </Card>
  );
}
