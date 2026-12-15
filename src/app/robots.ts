import type { MetadataRoute } from "next";
import { absoluteUrl } from "@/lib/seo";

// Read the site address when the request comes: the build does not know it.
export const dynamic = "force-dynamic";

/**
 * Private areas are not listed here on purpose: a visitor without a session is redirected to the sign-in page, which
 * says `noindex`. A robots.txt block would hide that from the crawler and could leave bare addresses in the index.
 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: "/", disallow: "/api/" },
    sitemap: absoluteUrl("/sitemap.xml"),
  };
}
