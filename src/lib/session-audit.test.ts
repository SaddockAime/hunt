import { globSync, readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

// E11-5: every way into the server checks the session itself, so a proxy
// matcher mistake can't expose data. Server Actions go through action(),
// route handlers through route(); these are the only exceptions.
const SIGNED_OUT_ACTIONS = new Map([
  // publicAction: signing in, and the same through the form's own submit (#187)
  ["src/app/login/actions.ts", ["signIn", "signInWithForm"]],
  ["src/lib/auth/actions.ts", ["signOut"]], // only clears the cookie
  // hunt: choosing the first password, refused once one is set and without the setup code (owner-code.ts)
  ["src/app/first-run/actions.ts", ["choosePassword"]],
  // hunt: Forgot your password: making a code only writes it to the data folder; a new password needs it (owner-code.ts)
  ["src/app/reset-password/actions.ts", ["askForResetCode", "resetPassword"]],
]);
const OPEN_ROUTES = new Set([
  "src/app/api/health/route.ts", // for health checks; says nothing private
  // Google's redirect comes from Google's site, so route()'s same-origin check
  // would refuse it; it checks the session and its signed state itself (E15-1).
  "src/app/api/google/callback/route.ts",
  // hunt: Microsoft's, the same way (mail/microsoft.ts).
  "src/app/api/microsoft/callback/route.ts",
  // The Claude connector (#221) is called by Claude, not the browser: it
  // checks its OAuth token instead, and answers 404 while it's off.
  "src/app/api/mcp/route.ts",
  "src/app/api/oauth/metadata/route.ts",
  "src/app/api/oauth/protected-resource/route.ts",
  "src/app/api/oauth/register/route.ts",
  "src/app/api/oauth/token/route.ts",
  // How the desktop app signs in, on a server it started: it starts a session, so
  // there's none to check yet. It checks its launch's token, and answers 404 without it.
  "src/app/api/desktop/sign-in/route.ts",
  // Signing the system browser in from the desktop app (#365, #327): the app asks
  // with its launch token, and the browser opens the one-time link, before it
  // has a session. Both answer 404 on a server the desktop app didn't start.
  "src/app/api/desktop/browser-link/route.ts",
  "src/app/api/desktop/browser-sign-in/route.ts",
]);

const sources = globSync("src/**/*.{ts,tsx}").filter((file) => !/\.test\.tsx?$/.test(file) && !file.startsWith("src/generated/"));
const read = (file: string) => readFileSync(file, "utf8");
const isActionFile = (source: string) => /^\s*["']use server["'];?/.test(source);
const exportsOf = (source: string) => [...source.matchAll(/^export\s+(?:async\s+)?(?:const|function|let|var|default)\s*(\w*)\s*(?:=\s*(\w+))?/gm)];

describe("session checks (E11-5)", () => {
  const actionFiles = sources.filter((file) => isActionFile(read(file)));

  it("finds the Server Action files and route handlers", () => {
    expect(actionFiles.length).toBeGreaterThan(10);
    expect(globSync("src/app/**/route.ts").length).toBeGreaterThan(5);
  });

  it("defines every Server Action with action()", () => {
    const unchecked = actionFiles.flatMap((file) =>
      exportsOf(read(file))
        .filter(([, name, wrapper]) => wrapper !== "action" && !SIGNED_OUT_ACTIONS.get(file)?.includes(name))
        .map(([line]) => `${file}: ${line}`),
    );
    expect(unchecked).toEqual([]);
  });

  it("marks whole files only, never single functions, as Server Actions", () => {
    const inline = sources.filter((file) => {
      const source = read(file);
      return source.match(/^\s*["']use server["'];?\s*$/gm)?.length !== (isActionFile(source) ? 1 : undefined);
    });
    expect(inline).toEqual([]);
  });

  it("checks the session on every page but the sign-in, first-run, front door and Forgot your password pages", () => {
    // The (app) layout checks for everything inside it; print pages take the renderer's token too.
    expect(read("src/app/(app)/layout.tsx")).toContain("await verifySession()");
    const unchecked = globSync("src/app/**/page.tsx").filter(
      (file) =>
        !file.startsWith("src/app/(app)/") &&
        !file.startsWith("src/app/login/") &&
        // hunt: the setup and reset codes (owner-code.ts) are the proof there; first-run sends to /login once a password is set.
        file !== "src/app/first-run/page.tsx" &&
        file !== "src/app/reset-password/page.tsx" &&
        // hunt: the front door says what hunt is and reads nothing of the owner's; signed in, it sends them to the dashboard.
        file !== "src/app/home/page.tsx" &&
        !/await (verifySession|verifyPrintAccess)\(/.test(read(file)),
    );
    expect(unchecked).toEqual([]);
  });

  it("checks the session in Google's and Microsoft's callbacks itself", () => {
    for (const file of ["src/app/api/google/callback/route.ts", "src/app/api/microsoft/callback/route.ts"]) {
      const source = read(file);
      expect(source, file).toContain("await getSession()");
      expect(source, file).toContain("await verifyState(");
    }
  });

  it("checks the token and the switch in the Claude connector itself (#221)", () => {
    const mcp = read("src/app/api/mcp/route.ts");
    expect(mcp).toContain("await verifyAccessToken(");
    for (const file of [...OPEN_ROUTES].filter((entry) => /\/api\/(mcp|oauth)\//.test(entry))) {
      expect(read(file), file).toContain("if (!(await connectorSince())) return new Response(null, { status: 404 });");
    }
  });

  it("defines every route handler with route()", () => {
    const unchecked = globSync("src/app/**/route.ts")
      .filter((file) => !OPEN_ROUTES.has(file))
      .flatMap((file) =>
        exportsOf(read(file))
          .filter(([, name, wrapper]) => /^(GET|HEAD|POST|PUT|PATCH|DELETE|OPTIONS)$/.test(name) && wrapper !== "route")
          .map(([line]) => `${file}: ${line}`),
      );
    expect(unchecked).toEqual([]);
  });
});
