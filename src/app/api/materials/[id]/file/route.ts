import { NextResponse } from "next/server";
import { DEFAULT_LOCALE, LOCALE_COOKIE, isLocale, withLocale } from "@/lib/i18n";
import { openMaterial } from "@/server/dal/library.dal";
import { ForbiddenError, LibraryError, NotFoundError, UnauthorizedError } from "@/server/errors";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/materials/:id/file[?download] — checks who is asking (in the data layer), then sends the browser
 * to a short-lived storage address. The file itself never passes through this server.
 */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  try {
    const address = await openMaterial(id, new URL(req.url).searchParams.has("download"));
    // Never cached: the permission is checked again on every click.
    return new Response(null, { status: 302, headers: { Location: address, "Cache-Control": "private, no-store" } });
  } catch (error) {
    if (error instanceof UnauthorizedError) {
      // A link opened after the session ran out: sign in, then back to the library.
      const cookie = req.headers.get("cookie")?.match(new RegExp(`${LOCALE_COOKIE}=([a-z]{2})`))?.[1];
      const locale = isLocale(cookie) ? cookie : DEFAULT_LOCALE;
      const next = encodeURIComponent(withLocale(locale, "/dashboard/library"));
      // Relative on purpose, as in /api/open.
      return new Response(null, { status: 307, headers: { Location: `${withLocale(locale, "/auth/login")}?next=${next}`, "Cache-Control": "no-store" } });
    }
    if (error instanceof ForbiddenError) return NextResponse.json({ error: "forbidden" }, { status: 403 });
    if (error instanceof NotFoundError) return NextResponse.json({ error: "not_found" }, { status: 404 });
    if (error instanceof LibraryError) return NextResponse.json({ error: error.code }, { status: 503 });
    console.error("[library] file failed", error);
    return NextResponse.json({ error: "server_error" }, { status: 500 });
  }
}
