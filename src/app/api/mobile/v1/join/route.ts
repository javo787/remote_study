import { z } from "zod";
import { joinCourse } from "@/server/dal/tests.dal";
import { mobileRoute, reply } from "@/server/mobile";

export const dynamic = "force-dynamic";

const body = z.object({ code: z.string().min(1).max(40) });

export const POST = mobileRoute(async (req) => {
  const parsed = body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return reply({ code: "badCode" }, 400);
  return reply(await joinCourse(parsed.data.code));
});
