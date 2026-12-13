import { NextResponse, type NextRequest } from "next/server";
import { isLocale, withLocale } from "@/lib/i18n";
import { startBroadcast } from "@/server/dal/broadcast.dal";
import { BroadcastError, ForbiddenError, NotFoundError, UnauthorizedError } from "@/server/errors";

export const dynamic = "force-dynamic";

function sameHost(origin: string, host: string | null) {
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

/**
 * "Start broadcast". The mentor's button posts here from a form that opens a new tab; this checks who is asking and
 * whether it is the right time, then sends the browser on to the Google Meet / Zoom address. The address is never put
 * in a page, so it can only be reached through this check.
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  // Only our own pages may post here (a malicious page must not be able to start somebody's lesson).
  const origin = req.headers.get("origin");
  if (origin && !sameHost(origin, req.headers.get("host"))) return new NextResponse(null, { status: 403 });

  const raw = (await req.formData().catch(() => null))?.get("locale");
  const locale = typeof raw === "string" && isLocale(raw) ? raw : "en";
  const { id } = await params;

  // A relative Location, so the browser keeps the public address (behind Render or Cloudflare this server only
  // knows its own internal one).
  const goTo = (path: string, search = "") => new NextResponse(null, { status: 303, headers: { Location: `${withLocale(locale, path)}${search}`, "Cache-Control": "no-store" } });
  const notice = (code: string) => goTo("/mentor", `?notice=${code}`);

  try {
    const { url } = await startBroadcast(id);
    return NextResponse.redirect(url, { status: 303, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof UnauthorizedError) return goTo("/auth/login");
    if (error instanceof BroadcastError) return notice(error.code);
    if (error instanceof ForbiddenError || error instanceof NotFoundError) return notice("forbidden");
    console.error("[broadcast] start failed", error);
    return notice("generic");
  }
}
