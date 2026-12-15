import type { NextRequest } from "next/server";
import { LOCALE_COOKIE, DEFAULT_LOCALE, detectLocale, isLocale, withLocale } from "@/lib/i18n";
import { homeForRole } from "@/lib/rbac";
import { getCurrentUser } from "@/server/auth";

export const dynamic = "force-dynamic";

/**
 * Where the installed app opens (`start_url` in the manifest): the cabinet of whoever is signed in,
 * otherwise the public home page. The answer depends on the person, so it is never cached.
 *
 * The redirect target is a relative path on purpose. In the Docker image the server listens on
 * HOSTNAME=0.0.0.0, and the absolute URL Next builds in a route handler then reads http://0.0.0.0:3000,
 * which no phone can open. A relative Location always stays on the address the person used.
 */
export async function GET(req: NextRequest) {
  const fromCookie = req.cookies.get(LOCALE_COOKIE)?.value;
  const locale = isLocale(fromCookie) ? fromCookie : (detectLocale(req.headers.get("accept-language")) ?? DEFAULT_LOCALE);
  const user = await getCurrentUser().catch(() => null);

  return new Response(null, {
    status: 307,
    headers: {
      Location: user ? withLocale(locale, homeForRole(user.role)) : `/${locale}`,
      "Cache-Control": "no-store",
      Vary: "Cookie, Accept-Language",
    },
  });
}
