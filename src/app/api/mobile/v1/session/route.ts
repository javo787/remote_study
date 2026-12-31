import type { NextRequest } from "next/server";
import { resolveFirebaseSignIn } from "@/server/firebase-auth";
import { bearer, reply } from "@/server/mobile";

export const dynamic = "force-dynamic";

/**
 * Called right after sign-in: finds the account of this Firebase user. It never creates one: people register on the
 * site, so a Google or Apple account nobody has registered with is turned away.
 */
export async function POST(req: NextRequest) {
  const idToken = bearer(req);
  if (!idToken) return reply({ code: "unauthorized" }, 401);
  const result = await resolveFirebaseSignIn({ idToken }, { create: false });
  if (!result.ok) return reply({ code: result.reason }, result.reason === "invalidToken" ? 401 : 403);
  if (result.user.role !== "student") return reply({ code: "notStudent" }, 403);
  const { id, name, email } = result.user;
  return reply({ user: { id, name, email } });
}
