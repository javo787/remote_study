import { z } from "zod";
import { getStudyLibrary } from "@/server/dal/study.dal";
import { mobileRoute, reply } from "@/server/mobile";

export const dynamic = "force-dynamic";

const body = z.object({ since: z.string().max(40).optional(), have: z.record(z.string().max(60), z.string().max(40)).optional() });

/** The device says what it has; the reply holds what changed. Anything unreadable gets everything. */
export const POST = mobileRoute(async (req) => {
  const parsed = body.safeParse(await req.json().catch(() => null));
  return reply(await getStudyLibrary(parsed.success ? parsed.data : {}));
});
