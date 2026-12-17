import { type NextRequest, NextResponse } from "next/server";

import { getSession } from "@/lib/auth/session";
import { callbackOutcome, GoogleError, logLine } from "@/lib/google/errors";
import { verifyState } from "@/lib/google/oauth";
import { publicOrigin } from "@/lib/google/origin";
import { logServerError, logServerWarning } from "@/lib/log";
import { saveMicrosoftAccount } from "@/lib/mail/account";
import { exchangeMicrosoftCode, forgetMicrosoftToken, MICROSOFT_CALLBACK, MICROSOFT_PKCE_COOKIE, microsoftAddress, microsoftRedirectUri } from "@/lib/mail/microsoft";

/**
 * hunt: where Microsoft sends the browser back after its sign-in. It comes
 * from Microsoft's site, so route()'s same-origin check can't apply: the
 * signed state proves hunt started it, the PKCE cookie that it's this
 * browser, and the session that it's the user.
 */
export async function GET(request: NextRequest): Promise<Response> {
  const origin = publicOrigin(request);
  const back = (outcome: string) => {
    const url = new URL("/settings?section=mailbox", origin);
    url.searchParams.set("microsoft", outcome);
    const response = NextResponse.redirect(url);
    response.headers.set("cache-control", "private, no-store");
    response.cookies.set(MICROSOFT_PKCE_COOKIE, "", { path: MICROSOFT_CALLBACK, maxAge: 0 });
    return response;
  };

  if (!(await getSession())) return NextResponse.redirect(new URL("/login", origin));
  const params = request.nextUrl.searchParams;
  if (!(await verifyState(params.get("state")))) return back("expired");
  if (params.get("error")) return back(params.get("error") === "access_denied" ? "denied" : "failed");
  const code = params.get("code");
  const verifier = request.cookies.get(MICROSOFT_PKCE_COOKIE)?.value;
  if (!code) return back("failed");
  if (!verifier) return back("expired");

  try {
    const tokens = await exchangeMicrosoftCode(code, microsoftRedirectUri(origin), verifier);
    if (!tokens.refresh_token) return back("failed");
    const email = await microsoftAddress(tokens.access_token);
    if (!email) return back("failed");
    forgetMicrosoftToken();
    await saveMicrosoftAccount({ email, refreshToken: tokens.refresh_token, scopes: tokens.scope });
    return back("connected");
  } catch (error) {
    if (error instanceof GoogleError) logServerWarning("microsoft callback", logLine(error));
    else logServerError("microsoft callback", error);
    return back(error instanceof GoogleError ? callbackOutcome(error) : "failed");
  }
}
