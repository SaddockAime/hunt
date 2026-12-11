"use client";

import { useEffect } from "react";

/**
 * hunt: registers public/sw.js, which shows a page saying hunt can't be
 * reached when the phone or computer is offline, and caches nothing else.
 * Not in development (it would get in the way of reloads), and not in the
 * desktop app, which runs hunt on its own computer.
 */
export function ServiceWorker() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production") return;
    if (!("serviceWorker" in navigator) || navigator.userAgent.includes("Electron")) return;
    navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => {
      // Without it hunt works the same; only the offline page is missing.
    });
  }, []);
  return null;
}
