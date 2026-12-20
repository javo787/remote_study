import { NextResponse, type NextRequest } from "next/server";
import { DEFAULT_LOCALE, LOCALE_COOKIE, detectLocale, isLocale, splitLocale } from "@/lib/i18n";
import { AREA_ROLES } from "@/lib/rbac";
import { buildCsp } from "@/lib/csp";

/**
 * Edge-safe first line of defence:
 *  1. make sure every URL carries a locale prefix (cookie → Accept-Language → default)
 *  2. bounce requests for private areas that have no session cookie at all
 * The real authorisation check happens on the server (verifySession / requireRole / DAL).
 */
const SESSION_COOKIES = ["authjs.session-token", "__Secure-authjs.session-token"];

export function middleware(req: NextRequest) {
  const { pathname, search } = req.nextUrl;
  const { locale, rest } = splitLocale(pathname);

  if (!locale) {
    const fromCookie = req.cookies.get(LOCALE_COOKIE)?.value;
    const target = isLocale(fromCookie) ? fromCookie : detectLocale(req.headers.get("accept-language")) ?? DEFAULT_LOCALE;
    const url = req.nextUrl.clone();
    url.pathname = `/${target}${pathname === "/" ? "" : pathname}`;
    const res = NextResponse.redirect(url);
    // The destination depends on the visitor, so no cache may hand one visitor's redirect to another.
    res.headers.set("Vary", "Accept-Language, Cookie");
    return res;
  }

  const area = rest.split("/")[1] ?? "";
  if (area in AREA_ROLES) {
    const hasSession = SESSION_COOKIES.some((name) => req.cookies.has(name));
    if (!hasSession) {
      const url = req.nextUrl.clone();
      url.pathname = `/${locale}/auth/login`;
      url.search = `?next=${encodeURIComponent(pathname + search)}`;
      return NextResponse.redirect(url);
    }
  }

  const res = NextResponse.next();
  res.headers.set("Content-Security-Policy", buildCsp({
      dev: process.env.NODE_ENV !== "production",
      env: { S3_ENDPOINT: process.env.S3_ENDPOINT, NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN },
    }));
  if (req.cookies.get(LOCALE_COOKIE)?.value !== locale) {
    res.cookies.set(LOCALE_COOKIE, locale, { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax" });
  }
  return res;
}

export const config = {
  // Skip Next internals, the auth/PDF API routes and any file with an extension.
  matcher: ["/((?!api|_next|.*\\..*).*)"],
};
