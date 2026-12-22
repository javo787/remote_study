import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { CardsError } from "@/server/dal/cards.core";
import { discardImport } from "@/server/dal/anki.dal";
import { ForbiddenError, NotFoundError, UnauthorizedError } from "@/server/errors";

export const dynamic = "force-dynamic";

const body = z.object({ deckId: z.string().min(1).max(64), key: z.string().min(1).max(200) });

/** A malformed `Origin` (such as the word "null" that sandboxed frames send) is no more welcome than a foreign one. */
const sameSite = (req: NextRequest) => {
  const origin = req.headers.get("origin");
  if (!origin) return true;
  try {
    return new URL(origin).host === req.headers.get("host");
  } catch {
    return false;
  }
};

/**
 * Throws away an Anki package that a teacher sent and then walked away from: the tab was closed, or a link was followed
 * before "Add" or "Cancel". A route rather than a Server Action because a Server Action called while a page is being
 * left is posted to the page the browser is moving to, which does not know it, and nothing happens; `keepalive` lets this
 * request finish after the page is gone. Best effort by design: what is left is swept up later (`createImportUpload`).
 *
 * 204 it is gone (or was never there), 400 not understood, 401 no session, 403 not for this account or another site's
 * request, 404 not this teacher's file, 409 file storage is not connected.
 */
export async function POST(req: NextRequest) {
  if (!sameSite(req)) return new NextResponse(null, { status: 403 });
  const parsed = body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return new NextResponse(null, { status: 400 });

  try {
    await discardImport(parsed.data.deckId, parsed.data.key);
    return new NextResponse(null, { status: 204 });
  } catch (error) {
    if (error instanceof UnauthorizedError) return new NextResponse(null, { status: 401 });
    if (error instanceof ForbiddenError) return new NextResponse(null, { status: 403 });
    if (error instanceof NotFoundError) return new NextResponse(null, { status: 404 });
    if (error instanceof CardsError) return NextResponse.json({ code: error.code }, { status: 409, headers: { "Cache-Control": "no-store" } });
    console.error("[cards] discarding a package failed", error);
    return new NextResponse(null, { status: 500 });
  }
}
