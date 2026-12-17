"use client";

import { useCallback, useTransition } from "react";

import { toastCallFailure } from "@/components/toast";

/**
 * `useTransition`, for transitions that call Server Actions. Where React
 * sends a rejection inside `startTransition(async …)` to the nearest error
 * boundary, replacing the whole screen, this shows it as a toast and ends the
 * transition, so the button works again. Redirects pass through to Next.
 *
 *     const [pending, startTransition] = useSafeTransition();
 *     startTransition(async () => toastResult(await markSent({ id })));
 */
export function useSafeTransition(): [boolean, (run: () => void | Promise<void>) => void] {
  const [pending, startTransition] = useTransition();
  const start = useCallback(
    (run: () => void | Promise<void>) => {
      startTransition(() => {
        const result = run();
        // A body that isn't async has nothing to reject; a thrown error there is a bug to see, not to hide.
        if (!(result instanceof Promise)) return;
        return result.catch((error: unknown) => toastCallFailure(error));
      });
    },
    [startTransition],
  );
  return [pending, start];
}
