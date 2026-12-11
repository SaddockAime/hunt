import { NextResponse } from "next/server";

import { pkcePair, signState } from "@/lib/google/oauth";
import { publicOrigin } from "@/lib/google/origin";
import { MICROSOFT_CALLBACK, MICROSOFT_PKCE_COOKIE, microsoftAuthorizeUrl, microsoftClient, microsoftRedirectUri } from "@/lib/mail/microsoft";
import { route } from "@/lib/route";

const BACK = "/settings?section=mailbox";

/**
 * hunt: starts connecting Outlook.com or Microsoft 365 (mail/microsoft.ts).
 * Sends the browser to Microsoft's sign-in, which comes back to
 * /api/microsoft/callback; as with Google, the user's own app registration.
 */
export const GET = route(async (request) => {
  const origin = publicOrigin(request);
  const client = await microsoftClient();
  if (!client) {
    const url = new URL(BACK, origin);
    url.searchParams.set("microsoft", "not-configured");
    return NextResponse.redirect(url);
  }
  const state = await signState(BACK);
  const { verifier, challenge } = pkcePair();
  const response = NextResponse.redirect(microsoftAuthorizeUrl({ clientId: client.id, redirect: microsoftRedirectUri(origin), state, challenge }));
  // Only this browser, coming back within ten minutes, can trade the code.
  response.cookies.set(MICROSOFT_PKCE_COOKIE, verifier, { httpOnly: true, sameSite: "lax", path: MICROSOFT_CALLBACK, maxAge: 600, secure: origin.startsWith("https:") });
  return response;
});
