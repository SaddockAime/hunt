// Tests for scripts/affected.mjs, on a small made-up copy of hunt's layout.
// Run with `yarn test:scripts` (Node's own test runner: nothing to install).
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, before, test } from "node:test";

import { importGraph, plan, routeFor, screens } from "./affected.mjs";

let root = "";
const write = (file, text = "") => {
  mkdirSync(dirname(join(root, file)), { recursive: true });
  writeFileSync(join(root, file), text);
};

before(() => {
  root = mkdtempSync(join(tmpdir(), "affected-"));
  write("src/app/layout.tsx", `import "./globals.css";\nimport { Shell } from "@/components/shell";`);
  write("src/app/globals.css");
  write("src/app/manifest.ts");
  write("src/app/(app)/calendar/page.tsx", `import { days } from "@/lib/days";\nimport { CalendarScreen } from "./calendar-screen";`);
  write("src/app/(app)/calendar/calendar-screen.tsx", `"use client";`);
  write("src/app/(app)/inbox/page.tsx", `import {\n  mail,\n} from "@/lib/mail";`);
  write("src/app/(app)/applications/[id]/page.tsx", `const view = await import("@/lib/days");`);
  write("src/app/api/export/route.ts", `export { GET } from "@/lib/export";`);
  write("src/components/shell.tsx");
  write("src/lib/days.ts");
  write("src/lib/days.test.ts", `import { days } from "./days";`);
  write("src/lib/mail.ts", `import { days } from "./days";`);
  write("src/lib/export.ts");
  write("src/lib/orphan.ts");
  write("src/proxy.ts", `import { csp } from "@/lib/csp";`);
  write("src/lib/csp.ts");
  write("src/instrumentation.ts");
  for (const spec of ["calendar", "inbox", "data", "applications"]) write(`e2e/${spec}.spec.ts`);
  write(
    "e2e/routes.json",
    JSON.stringify({
      specs: {
        "e2e/calendar.spec.ts": ["/calendar"],
        "e2e/inbox.spec.ts": ["/inbox"],
        "e2e/data.spec.ts": ["/api/export"],
        "e2e/applications.spec.ts": ["/applications/[id]", "/calendar"],
      },
    }),
  );
});
after(() => rmSync(root, { recursive: true, force: true }));

const planFor = (...changed) => plan({ root, changed });

test("a screen is made of its page, the layouts above it and all they import", () => {
  const { made, loose } = screens(importGraph(root));
  assert.deepEqual([...made.keys()].sort(), ["/api/export", "/applications/[id]", "/calendar", "/inbox"]);
  assert.deepEqual([...made.get("/calendar")].sort(), ["src/app/(app)/calendar/calendar-screen.tsx", "src/app/(app)/calendar/page.tsx", "src/app/globals.css", "src/app/layout.tsx", "src/components/shell.tsx", "src/lib/days.ts"]);
  // A route under /api isn't wrapped by a layout it doesn't sit under… but the root layout is above everything.
  assert.ok(made.get("/api/export").has("src/lib/export.ts"));
  // An import over several lines, and one made while running.
  assert.ok(made.get("/inbox").has("src/lib/mail.ts"));
  assert.ok(made.get("/applications/[id]").has("src/lib/days.ts"));
  assert.deepEqual([...loose].sort(), ["src/app/manifest.ts", "src/instrumentation.ts", "src/lib/csp.ts", "src/proxy.ts"]);
});

test("a path finds its screen, the most exact one first", () => {
  const routes = ["/", "/applications", "/applications/[id]", "/print/[doc]/[id]", "/print/base", "/files/[...path]"];
  assert.equal(routeFor("/applications/abc123", routes), "/applications/[id]");
  assert.equal(routeFor("/applications/", routes), "/applications");
  assert.equal(routeFor("/print/base", routes), "/print/base");
  assert.equal(routeFor("/print/letter/7", routes), "/print/[doc]/[id]");
  assert.equal(routeFor("/files/a/b/c", routes), "/files/[...path]");
  assert.equal(routeFor("/", routes), "/");
  assert.equal(routeFor("/nowhere", routes), null);
});

test("a file used by one screen runs the specs that visit it, and the tests that reach it", () => {
  const result = planFor("src/app/(app)/calendar/calendar-screen.tsx");
  assert.equal(result.e2e, "some");
  assert.deepEqual(result.specs, ["e2e/applications.spec.ts", "e2e/calendar.spec.ts"]);
  assert.deepEqual(result.rest, ["e2e/data.spec.ts", "e2e/inbox.spec.ts"]);
  assert.equal(result.unit, "related");
  assert.deepEqual(result.unitFiles, ["src/app/(app)/calendar/calendar-screen.tsx"]);
  assert.equal(result.sqlite, false);
});

test("a shared file reaches every screen that imports it, directly or not", () => {
  const result = planFor("src/lib/days.ts");
  assert.deepEqual(result.specs, ["e2e/applications.spec.ts", "e2e/calendar.spec.ts", "e2e/inbox.spec.ts"]);
  assert.deepEqual(result.rest, ["e2e/data.spec.ts"]);
});

test("what every screen is made of runs every browser test", () => {
  assert.equal(planFor("src/components/shell.tsx").e2e, "all");
  const styles = planFor("src/app/globals.css");
  assert.equal(styles.e2e, "all");
  // The unit tests' runner doesn't follow styles: all of them.
  assert.equal(styles.unit, "all");
});

test("what runs for every request, at start-up or on its own runs every browser test", () => {
  for (const file of ["src/proxy.ts", "src/lib/csp.ts", "src/instrumentation.ts", "src/app/manifest.ts"]) assert.equal(planFor(file).e2e, "all", file);
});

test("code no screen is known to use runs every browser test", () => {
  assert.equal(planFor("src/lib/orphan.ts").e2e, "all");
});

test("a screen no spec is recorded as visiting runs every browser test", () => {
  write("src/app/print/[id]/page.tsx", `import { sheet } from "@/lib/sheet";`);
  write("src/lib/sheet.ts");
  try {
    const result = planFor("src/lib/sheet.ts");
    assert.equal(result.e2e, "all");
    assert.match(result.reasons.join(" "), /no spec is recorded as visiting \/print\/\[id\]/);
  } finally {
    rmSync(join(root, "src/app/print"), { recursive: true });
    rmSync(join(root, "src/lib/sheet.ts"));
  }
});

test("a spec that was never recorded can't be skipped", () => {
  write("e2e/new.spec.ts");
  try {
    const result = planFor("src/lib/export.ts");
    assert.equal(result.e2e, "all");
    assert.match(result.reasons.join(" "), /e2e\/new\.spec\.ts has no recorded screens/);
    // Unless it's the change itself: then it runs anyway.
    assert.deepEqual(planFor("src/lib/export.ts", "e2e/new.spec.ts").specs, ["e2e/data.spec.ts", "e2e/new.spec.ts"]);
  } finally {
    rmSync(join(root, "e2e/new.spec.ts"));
  }
});

test("a changed spec runs whole, with the smoke set of the rest", () => {
  const result = planFor("e2e/inbox.spec.ts");
  assert.equal(result.e2e, "some");
  assert.deepEqual(result.specs, ["e2e/inbox.spec.ts"]);
  assert.equal(result.rest.length, 3);
  assert.equal(result.unit, "none");
});

test("a changed unit test runs itself and no browser test", () => {
  const result = planFor("src/lib/days.test.ts");
  assert.deepEqual([result.unit, result.unitFiles, result.e2e], ["related", ["src/lib/days.test.ts"], "none"]);
});

test("the guides, the desktop app and the install files run no test", () => {
  const result = planFor("README.md", "docs/install.md", "desktop/src/main.ts", "compose.lite.yml", "hunt.sh", ".github/workflows/image.yml");
  assert.deepEqual([result.unit, result.e2e, result.sqlite], ["none", "none", false]);
});

test("what every test is built on runs everything", () => {
  for (const file of ["package.json", "yarn.lock", "prisma/schema.prisma", "src/test/db.ts", "vitest.config.mts", ".github/workflows/ci.yml", "scripts/affected.mjs"]) {
    const result = planFor(file);
    assert.deepEqual([result.unit, result.e2e, result.sqlite], ["all", "all", true], file);
  }
  // The browser tests' own machinery: all of them, and no unit test.
  assert.deepEqual([planFor("e2e/support.ts").unit, planFor("e2e/support.ts").e2e], ["none", "all"]);
  assert.equal(planFor("playwright.config.ts").e2e, "all");
});

test("a file of a kind nobody listed runs everything", () => {
  const result = planFor("something.toml");
  assert.deepEqual([result.unit, result.e2e], ["all", "all"]);
});

test("no list of changes, or a full run asked for, runs everything", () => {
  assert.deepEqual([planFor().unit, planFor().e2e], ["all", "all"]);
  const full = plan({ root, changed: ["README.md"], full: true });
  assert.deepEqual([full.unit, full.e2e, full.sqlite], ["all", "all", true]);
});

test("a deleted file is left to the files that imported it", () => {
  const result = planFor("src/lib/gone.ts", "src/lib/mail.ts");
  assert.deepEqual(result.specs, ["e2e/inbox.spec.ts"]);
  assert.deepEqual(result.unitFiles, ["src/lib/mail.ts"]);
});

test("database code is tried on SQLite too", () => {
  write("src/lib/database.ts");
  write("src/lib/store.db.test.ts");
  try {
    assert.equal(planFor("src/lib/store.db.test.ts").sqlite, true);
    assert.equal(planFor("src/lib/database.ts").sqlite, true);
  } finally {
    rmSync(join(root, "src/lib/database.ts"));
    rmSync(join(root, "src/lib/store.db.test.ts"));
  }
});
