import type { NextRequest } from "next/server";
import { z } from "zod";
import { resolveFirebaseSignIn } from "@/server/firebase-auth";
import { bearer, reply } from "@/server/mobile";

export const dynamic = "force-dynamic";

const body = z.object({ name: z.string().max(200).optional() });

/** Called right after sign-in: finds the account of this Firebase user, or creates a student account (as the site does). */
export async function POST(req: NextRequest) {
  const idToken = bearer(req);
  if (!idToken) return reply({ code: "unauthorized" }, 401);
  const parsed = body.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return reply({ code: "invalid" }, 400);
  const result = await resolveFirebaseSignIn({ idToken, name: parsed.data.name });
  if (!result.ok) return reply({ code: result.reason }, result.reason === "invalidToken" ? 401 : 403);
  if (result.user.role !== "student") return reply({ code: "notStudent" }, 403);
  const { id, name, email } = result.user;
  return reply({ user: { id, name, email } });
}
