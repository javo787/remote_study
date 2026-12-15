import { NextResponse, type NextRequest } from "next/server";
import { LOCALE_COOKIE, DEFAULT_LOCALE, detectLocale, isLocale, withLocale } from "@/lib/i18n";
import { homeForRole } from "@/lib/rbac";
import { getCurrentUser } from "@/server/auth";

export const dynamic = "force-dynamic";

/**
 * Where the installed app opens (`start_url` in the manifest): the cabinet of whoever is signed in,
 * otherwise the public home page. The answer depends on the person, so it is never cached.
 */
export async function GET(req: NextRequest) {
  const fromCookie = req.cookies.get(LOCALE_COOKIE)?.value;
  const locale = isLocale(fromCookie) ? fromCookie : (detectLocale(req.headers.get("accept-language")) ?? DEFAULT_LOCALE);
  const user = await getCurrentUser().catch(() => null);

  const url = req.nextUrl.clone();
  url.pathname = user ? withLocale(locale, homeForRole(user.role)) : `/${locale}`;
  url.search = "";
  const res = NextResponse.redirect(url);
  res.headers.set("Cache-Control", "no-store");
  res.headers.set("Vary", "Cookie, Accept-Language");
  return res;
}
