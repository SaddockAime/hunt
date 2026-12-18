import type { MetadataRoute } from "next";

/**
 * hunt: what a phone or a computer needs to install hunt as an app (Add to
 * Home Screen, or the browser's Install button). It names no one: the same
 * file for every copy of hunt. Served without signing in (src/proxy.ts), as
 * browsers fetch it without cookies.
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "hunt",
    short_name: "hunt",
    description: "Your job search, on your server.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    // hunt: Share a job's link to hunt (from the browser or another app) and New application opens with it, ready to read.
    share_target: { action: "/new", method: "GET", params: { title: "title", text: "text", url: "link" } },
    background_color: "#f4f2ed",
    theme_color: "#f4f2ed",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
