"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { toastResult } from "@/components/toast";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { callAction } from "@/lib/call-action";
import type { Country } from "@/lib/job-search/countries";
import type { SearchQuery } from "@/lib/job-search/search";
import type { LevelRange } from "@/lib/profile-levels";

import { LevelsPicker, type LevelChoice } from "../../(app)/profile/levels-field";
import { startLooking } from "./actions";

/** What work, where and at which level: saved, then searched for. */
export function JobsStep({ initial, suggestion, levels: saved, countries }: { initial: SearchQuery; suggestion: string; levels: LevelRange | null; countries: readonly Country[] }) {
  const router = useRouter();
  const [query, setQuery] = useState(initial);
  const [levels, setLevels] = useState<LevelChoice>(saved ?? { from: "", to: "" });
  const [searching, setSearching] = useState(false);
  const change = (next: Partial<SearchQuery>) => setQuery((current) => ({ ...current, ...next }));

  const search = async () => {
    const { from, to } = levels;
    if (searching || !from || !to) return;
    setSearching(true);
    const result = toastResult(await callAction(() => startLooking({ query, levels: { from, to } })));
    if (result.ok) router.push(result.data.id ? `/jobs?found=${result.data.id}` : "/jobs");
    else setSearching(false);
  };

  return (
    <form
      className="flex max-w-[560px] flex-col gap-5"
      onSubmit={(event) => {
        event.preventDefault();
        void search();
      }}
    >
      <Input label="What work are you looking for?" placeholder="e.g. accountant, driver, project officer" value={query.keywords} onChange={(event) => change({ keywords: event.target.value })} maxLength={200} required />
      {suggestion && !query.keywords && (
        <button type="button" onClick={() => change({ keywords: suggestion })} className="-mt-3 self-start text-meta text-muted underline underline-offset-3 hover:text-ink">
          From your profile: {suggestion}
        </button>
      )}
      <Select label="Country" value={query.country} onChange={(event) => change({ country: event.target.value })} required>
        <option value="" disabled>
          Choose…
        </option>
        {countries.map((country) => (
          <option key={country.code} value={country.code}>
            {country.name}
          </option>
        ))}
      </Select>
      <Input label="City or district" hint="Leave it empty to search the whole country." value={query.place} onChange={(event) => change({ place: event.target.value })} maxLength={200} />
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-[15px] font-medium">Your level</legend>
        <LevelsPicker value={levels} onChange={setLevels} />
      </fieldset>
      <Button type="submit" className="self-start" aria-disabled={searching || undefined}>
        {searching ? "Searching…" : "Show me jobs"}
      </Button>
    </form>
  );
}
