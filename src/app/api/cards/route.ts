import { NextResponse, type NextRequest } from "next/server";
import { cardsRequest } from "@/lib/srs/wire";
import { CardsError } from "@/server/dal/cards.core";
import { answerTyped, loadQueue, syncAnswers } from "@/server/dal/study.dal";
import { ForbiddenError, NotFoundError, UnauthorizedError } from "@/server/errors";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

/**
 * What the study screen talks to: the cards to study, a typed answer (only the server can judge it), and the answers a
 * device kept while it was offline. A route rather than a Server Action because the browser sends this from a
 * background queue, `keepalive` lets a request outlive the page, and the service worker sends it too (Background Sync).
 *
 * Status codes the browser relies on: 401 the session is gone (keep everything, sign in again), 403 and 404 the cards
 * are not for this account, 409 the request does not fit (`code` says how: `wrongUser`, `wrongMode`), 5xx try later.
 */
export async function POST(req: NextRequest) {
  const origin = req.headers.get("origin");
  if (origin && new URL(origin).host !== req.headers.get("host")) return new NextResponse(null, { status: 403 });

  const parsed = cardsRequest.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return new NextResponse(null, { status: 400 });
  const msg = parsed.data;

  try {
    const result =
      msg.op === "queue" ? await loadQueue({ deckId: msg.deckId, exclude: msg.exclude, limit: msg.limit })
      : msg.op === "typed" ? await answerTyped(msg)
      : await syncAnswers(msg);
    return NextResponse.json(result, { headers: NO_STORE });
  } catch (error) {
    if (error instanceof UnauthorizedError) return new NextResponse(null, { status: 401 });
    if (error instanceof ForbiddenError) return new NextResponse(null, { status: 403 });
    if (error instanceof NotFoundError) return new NextResponse(null, { status: 404 });
    if (error instanceof CardsError) return NextResponse.json({ code: error.code }, { status: 409, headers: NO_STORE });
    console.error("[cards] request failed", error);
    return new NextResponse(null, { status: 500 });
  }
}
