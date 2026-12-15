import type { MetadataRoute } from "next";
import { getDictionary } from "@/lib/i18n";
import { SITE_NAME } from "@/lib/seo";

/**
 * Web App Manifest: what the phone shows once the site is installed (icon, name, splash colours).
 * `start_url` goes through /api/open, which sends a signed-in person straight to their cabinet
 * and everyone else to the public home page, in their own language.
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: SITE_NAME,
    short_name: "Anvil",
    description: getDictionary("en").meta.description,
    start_url: "/api/open?source=pwa",
    scope: "/",
    display: "standalone",
    background_color: "#f7f8fb",
    theme_color: "#ff8a00",
    categories: ["education"],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-192.png", sizes: "192x192", type: "image/png", purpose: "maskable" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
