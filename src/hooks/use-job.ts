"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";

import { messages } from "@/lib/messages";
import type { JobView } from "@/lib/jobs/runner";

const POLL_MS = 1500;
/** Polling that keeps failing slows down to this, so a server that's down isn't asked twice a second. */
const MAX_POLL_MS = 30_000;
/** What a job that's no longer there ends with. */
export const JOB_GONE = "This is no longer kept: it was used or deleted.";
const finished = (job: JobView) => job.status === "DONE" || job.status === "FAILED";

/**
 * Follows a background job (E6-7): live through Server-Sent Events, or by
 * polling when the stream can't be used. Pass the id kept in the URL or on
 * the record, so a reloaded page picks the job up where it is. Bump
 * `revision` after a Retry to follow the job's new run. `onChange` hears
 * every update, e.g. to move on once the job is done.
 */
export function useJob<R = unknown>(
  id: string | null,
  revision = 0,
  onChange?: (job: JobView<R>) => void,
): JobView<R> | null {
  const [state, setState] = useState<{ id: string; job: JobView<R> } | null>(null);
  const listener = useRef(onChange);
  useLayoutEffect(() => {
    listener.current = onChange;
  });

  useEffect(() => {
    if (!id) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const update = (job: JobView<R>) => {
      if (stopped) return;
      setState({ id, job });
      listener.current?.(job);
    };

    let delay = POLL_MS;
    const poll = async () => {
      try {
        const response = await fetch(`/api/jobs/${id}`);
        // Used, discarded or past "Keep task data for": asking again won't bring it back.
        if (response.status === 404) return update({ id, type: "", status: "FAILED", step: null, error: JOB_GONE, result: null });
        // The session ended, or the request was refused: asking again will only be refused again.
        if (response.status === 401 || response.status === 403) {
          return update({ id, type: "", status: "FAILED", step: null, error: response.status === 401 ? messages.signedOut : messages.crossOrigin, result: null });
        }
        if (response.ok) {
          const job = (await response.json()) as JobView<R>;
          delay = POLL_MS;
          update(job);
          if (finished(job)) return;
        } else {
          // A server error: try again, a little later each time.
          delay = Math.min(delay * 2, MAX_POLL_MS);
        }
      } catch {
        // Offline for a moment, or an answer that wasn't JSON: try again, a little later each time.
        delay = Math.min(delay * 2, MAX_POLL_MS);
      }
      if (!stopped) timer = setTimeout(poll, delay);
    };

    const source = new EventSource(`/api/jobs/${id}/events`);
    source.onmessage = (event: MessageEvent<string>) => {
      let job: JobView<R>;
      try {
        job = JSON.parse(event.data) as JobView<R>;
      } catch {
        // A message cut off by a proxy: the next one, or the polling, will say where the job is.
        return;
      }
      update(job);
      if (finished(job)) source.close();
    };
    // Some proxies break event streams: fall back to asking now and then.
    source.onerror = () => {
      source.close();
      if (!stopped) void poll();
    };

    return () => {
      stopped = true;
      source.close();
      clearTimeout(timer);
    };
  }, [id, revision]);

  return state && state.id === id ? state.job : null;
}
