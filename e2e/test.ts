import { appendFileSync, mkdirSync } from "node:fs";
import { relative } from "node:path";

import { test as base, type BrowserContext } from "@playwright/test";

import { APP_PORT, SHARD_SUFFIX } from "./support";

export { devices, expect, type APIResponse, type Locator, type Page } from "@playwright/test";

/**
 * Playwright's `test`, which every spec imports from here. With
 * E2E_RECORD_ROUTES set (scripts/e2e.sh --record, and the full runs in CI) it
 * also writes down the paths of hunt each spec asked for, to
 * test-results/routes*.ndjson. scripts/affected.mjs turns those into
 * e2e/routes.json, which says which specs a change can reach.
 */
export const test = base.extend<{ recordedRoutes: void }>({
  recordedRoutes: [
    async ({ context, browser }, use, testInfo) => {
      if (!process.env.E2E_RECORD_ROUTES) return use();
      const paths = new Set<string>();
      const add = (address: string) => {
        const url = new URL(address);
        if (url.port === String(APP_PORT) && !url.pathname.startsWith("/_next/")) paths.add(url.pathname);
      };
      const watch = (opened: BrowserContext) => {
        opened.on("request", (request) => {
          // What Next.js fetches ahead for links on the screen isn't a visit.
          const headers = request.headers();
          if (!headers["next-router-prefetch"] && !headers["next-router-segment-prefetch"]) add(request.url());
        });
        // A screen shown from what was fetched ahead asks for nothing new; its address still changes.
        opened.on("page", (page) => page.on("framenavigated", (frame) => frame === page.mainFrame() && add(frame.url())));
      };
      watch(context);
      // Specs that open a second browser window of their own.
      const newContext = browser.newContext.bind(browser);
      browser.newContext = async (...options) => {
        const opened = await newContext(...options);
        watch(opened);
        return opened;
      };
      await use();
      browser.newContext = newContext;
      mkdirSync("test-results", { recursive: true });
      appendFileSync(`test-results/routes${SHARD_SUFFIX}.ndjson`, `${JSON.stringify({ spec: relative(process.cwd(), testInfo.file).split("\\").join("/"), paths: [...paths].sort() })}\n`);
    },
    { auto: true },
  ],
});
