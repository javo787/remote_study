import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { auth } from "@/server/auth";
import { rateLimit } from "@/server/rate-limit";
import { recordHeartbeat } from "@/server/dal/activity.dal";

export const dynamic = "force-dynamic";

const body = z.object({
  s: z.string().min(16).max(64),
  p: z.string().max(200),
  d: z.enum(["m", "d"]),
  f: z.literal(1).optional(),
});

/**
 * Receives the portal's heartbeat (see ActivityTracker). Cheap on purpose: the session cookie is read
 * from the JWT, with no user lookup. Failures are silent — tracking must never get in the user's way.
 */
export async function POST(req: NextRequest) {
  // Same-origin only: a page on another site must not be able to feed a visitor's log.
  const origin = req.headers.get("origin");
  if (origin && new URL(origin).host !== req.headers.get("host")) return new NextResponse(null, { status: 403 });

  const session = await auth();
  const user = session?.user;
  if (!user?.id || !user.role) return new NextResponse(null, { status: 401 });

  // One beat per tab every 30 s; this leaves room for many tabs and refuses a script that floods the log.
  if (!(await rateLimit(`activity:${user.id}`, 30, 60)).ok) return new NextResponse(null, { status: 429, headers: { "Retry-After": "60" } });

  const parsed = body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return new NextResponse(null, { status: 400 });
  const { s, p, d, f } = parsed.data;

  try {
    await recordHeartbeat({ id: user.id, role: user.role }, { sessionId: s, path: p, device: d === "m" ? "mobile" : "desktop", fresh: f === 1 });
  } catch (err) {
    console.error("[activity] heartbeat failed", err);
  }
  return new NextResponse(null, { status: 204, headers: { "Cache-Control": "no-store" } });
}
