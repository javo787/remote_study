import { z } from "zod";
import { updateMobileProfile } from "@/server/dal/mobile.dal";
import { mobileRoute, reply } from "@/server/mobile";

export const dynamic = "force-dynamic";

// The same limits as the site's profile form (features/users/schema.ts).
const body = z.object({
  name: z.string().trim().min(2).max(121).optional(),
  phone: z.string().trim().max(40).optional(),
  avatar: z.string().max(300).nullable().optional(),
});

export const POST = mobileRoute(async (req) => {
  const parsed = body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return reply({ code: "invalid" }, 400);
  return reply({ user: await updateMobileProfile(parsed.data) });
});
