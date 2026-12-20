import { NextResponse, type NextRequest } from "next/server";

import { passwordIsSet } from "@/lib/auth/password-store";
import { decodeSession, SESSION_COOKIE, sessionTokenOptions } from "@/lib/auth/session";
import { contentSecurityPolicy, createNonce } from "@/lib/csp";
import { isDesktopApp } from "@/lib/desktop";
import { messages } from "@/lib/messages";
import { PRINT_TOKEN_HEADER, verifyPrintToken } from "@/lib/pdf/print-token";

/** The Claude connector's endpoint, its sign-in and the metadata that points to them. */
const CONNECTOR_PATHS = /^\/(?:api\/(?:mcp|oauth)(?:\/|$)|\.well-known\/oauth-(?:authorization-server|protected-resource)(?:\/|$))/;

/**
 * Sends signed-out visitors to /login before a page renders (PRD AUTH-1),
 * and gives every page its Content-Security-Policy (E11-5). The sign-in check
 * is only the optimistic one (a valid, unexpired cookie; no database): pages,
 * layouts, actions and route handlers still check the session themselves, so
 * a matcher mistake can't expose data.
 */
export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  // hunt: the front door's own page (app/home) is shown at "/" by a rewrite, which the proxy sees again as /home; it holds nothing, so it passes for everyone.
  if (pathname === "/home") return pass(request);
  // hunt: until a password is chosen, there's only the first-run page (password-store.ts).
  if (pathname === "/first-run") return pass(request);
  if (!passwordIsSet()) {
    // Opened at its address, a new copy says what it is first; it leads on to the first-run page. The desktop app has its own sign-in.
    if (pathname === "/" && !isDesktopApp()) return frontDoor(request);
    if (pathname.startsWith("/api/")) return NextResponse.json({ error: messages.signedOut }, { status: 401 });
    return NextResponse.redirect(new URL("/first-run", request.url));
  }
  // hunt: "Forgot your password?" (owner-code.ts) is for signed-out visitors too.
  if (pathname === "/login" || pathname === "/reset-password") return pass(request);
  // The Claude connector (#221) brings its own credentials, an OAuth token,
  // which its routes check; they answer 404 while it's off.
  if (CONNECTOR_PATHS.test(pathname)) return NextResponse.next();
  // The desktop app signing itself in (desktop.ts), and the system browser
  // (desktop-browser.ts, #365): the routes check the token or the one-time code.
  if (pathname === "/api/desktop/sign-in" || pathname === "/api/desktop/browser-link" || pathname === "/api/desktop/browser-sign-in") {
    return NextResponse.next();
  }

  const session = await decodeSession(
    request.cookies.get(SESSION_COOKIE)?.value,
    sessionTokenOptions(),
  );
  if (session) return pass(request);

  // Server Actions answer a signed-out call with a friendly error themselves
  // (see action()); a redirect here would break their response.
  if (request.headers.has("next-action")) return pass(request);

  // The PDF renderer's headless Chromium opens print pages with a token
  // instead of a cookie; the page checks it again. The token is for the page
  // with its query: Fit to one page's steps are /print/base?fit=1 and so on.
  if (
    pathname.startsWith("/print/") &&
    (await verifyPrintToken(request.headers.get(PRINT_TOKEN_HEADER), `${pathname}${search}`))
  ) {
    return pass(request);
  }
  if (pathname.startsWith("/api/")) {
    return NextResponse.json({ error: messages.signedOut }, { status: 401 });
  }

  // hunt: someone opening this copy's address signed out meets the front door first, which leads to sign-in. The desktop app goes straight to sign-in.
  if (pathname === "/" && !isDesktopApp()) return frontDoor(request);
  const login = new URL("/login", request.url);
  if (pathname !== "/") login.searchParams.set("next", `${pathname}${search}`);
  return NextResponse.redirect(login);
}

/**
 * hunt: the front door (app/home) shown at the address itself, not behind a
 * redirect: the address stays "/", and the page at /home is only where it lives.
 * Signed in, "/" is the dashboard, so this is only for signed-out visitors.
 */
function frontDoor(request: NextRequest): NextResponse {
  const policy = policyFor(request);
  const headers = new Headers(request.headers);
  headers.set("content-security-policy", policy);
  const response = NextResponse.rewrite(new URL("/home", request.url), { request: { headers } });
  response.headers.set("content-security-policy", policy);
  return response;
}

function policyFor(request: NextRequest): string {
  // Behind a reverse proxy that ends TLS, only the forwarded header knows.
  const protocol = request.headers.get("x-forwarded-proto")?.split(",")[0].trim() ?? request.nextUrl.protocol.replace(/:$/, "");
  return contentSecurityPolicy(createNonce(), { dev: process.env.NODE_ENV === "development", https: protocol === "https" });
}

/**
 * Lets the request through. Pages get the policy on the response, and on the
 * request too: that's where Next.js finds the nonce for its scripts. API
 * answers (JSON, files) need none.
 */
function pass(request: NextRequest): NextResponse {
  if (request.nextUrl.pathname.startsWith("/api/")) return NextResponse.next();
  const policy = policyFor(request);
  const headers = new Headers(request.headers);
  headers.set("content-security-policy", policy);
  const response = NextResponse.next({ request: { headers } });
  response.headers.set("content-security-policy", policy);
  return response;
}

export const config = {
  matcher: [
    // Everything except the health check, Next.js' own assets (scripts,
    // styles, fonts, images), the dev server's hot-reload socket and public
    // files.
    "/((?!api/health(?:/|$)|_next/static/|_next/image|_next/hmr|favicon\\.ico$|manifest\\.webmanifest$|sw\\.js$|offline\\.html$|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|txt)$).*)",
  ],
};
