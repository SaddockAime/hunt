import type { Metadata, Viewport } from "next";
import { cookies } from "next/headers";
import { connection } from "next/server";

import { ServiceWorker } from "@/components/service-worker";
import { Toaster } from "@/components/toast";
import { fontVariables } from "@/fonts";
import { COLOR_SCHEME_COOKIE, parseColorScheme } from "@/lib/ui-preferences";

import "./globals.css";

export const metadata: Metadata = {
  title: { default: "hunt", template: "%s · hunt" },
  description: "Your job search, on your server.",
  // hunt: installable on a phone or a computer (manifest.ts); on iOS, from Share → Add to Home Screen.
  appleWebApp: { capable: true, title: "hunt", statusBarStyle: "default" },
};

/** hunt: the phone's address bar in the app's colours, and room for a notch (viewport-fit) the tab bar keeps clear of. */
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f4f2ed" },
    { media: "(prefers-color-scheme: dark)", color: "#22201d" },
  ],
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  // Every page renders per request: its scripts carry that request's CSP nonce (E11-5).
  await connection();
  // Light or dark as chosen in the sidebar; without a choice, the system's.
  const scheme = parseColorScheme((await cookies()).get(COLOR_SCHEME_COOKIE)?.value);
  return (
    <html lang="en" data-theme={scheme} className={`${fontVariables} h-full antialiased`}>
      <body className="min-h-full">
        {children}
        <Toaster />
        <ServiceWorker />
      </body>
    </html>
  );
}
