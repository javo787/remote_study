import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { LIMITS } from "@/lib/exam/limits";
import { rateLimit } from "@/server/rate-limit";
import { markSeen, openAttempt, reportViolation, saveAnswers, submitAttempt } from "@/server/dal/tests.dal";
import { ForbiddenError, NotFoundError, UnauthorizedError } from "@/server/errors";

export const dynamic = "force-dynamic";

const values = z
  .record(z.string().max(16), z.union([z.number().int().min(0).max(LIMITS.options), z.string().max(LIMITS.answer * 2)]))
  .refine((v) => Object.keys(v).length <= LIMITS.questions);

const body = z.discriminatedUnion("op", [
  z.object({ op: z.literal("open") }),
  z.object({ op: z.literal("seen") }),
  z.object({ op: z.literal("save"), values }),
  z.object({ op: z.literal("violation"), reason: z.string().max(40), key: z.string().min(1).max(40) }),
  z.object({ op: z.literal("submit"), values }),
]);

/**
 * What the exam screen talks to. A route (not Server Actions) so that saving answers, reporting violations and
 * submitting do not queue behind each other on a slow connection, and a save can outlive the page (`keepalive`).
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ attemptId: string }> }) {
  const origin = req.headers.get("origin");
  if (origin && new URL(origin).host !== req.headers.get("host")) return new NextResponse(null, { status: 403 });

  const parsed = body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return new NextResponse(null, { status: 400 });
  const { attemptId } = await params;
  // Keyed by attempt, not by address: a whole hub room shares one IP. Autosave runs about once a second at most.
  if (!(await rateLimit(`exam:${attemptId.slice(0, 64)}`, 240, 60)).ok) return new NextResponse(null, { status: 429, headers: { "Retry-After": "60" } });
  const msg = parsed.data;

  try {
    const result =
      msg.op === "open" ? await openAttempt(attemptId)
      : msg.op === "seen" ? await markSeen(attemptId).then(() => ({}))
      : msg.op === "save" ? await saveAnswers(attemptId, msg.values)
      : msg.op === "violation" ? await reportViolation(attemptId, msg.reason, msg.key)
      : await submitAttempt(attemptId, msg.values);
    return NextResponse.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof UnauthorizedError) return new NextResponse(null, { status: 401 });
    if (error instanceof ForbiddenError) return new NextResponse(null, { status: 403 });
    if (error instanceof NotFoundError) return new NextResponse(null, { status: 404 });
    console.error("[tests] attempt request failed", error);
    return new NextResponse(null, { status: 500 });
  }
}
