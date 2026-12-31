import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import { actorStore } from "@/server/actor";
import type { SessionUser } from "@/server/auth";
import { getStore } from "@/server/db";
import type { UserRecord } from "@/server/db/schema";
import { ForbiddenError, HomeworkError, NotFoundError, UnauthorizedError } from "@/server/errors";
import { verifyFirebaseToken } from "@/server/firebase-admin";
import { rateLimit } from "@/server/rate-limit";

/**
 * The door of the mobile app's API. The app is for students: it proves who is asking with a Firebase ID token on every
 * request, the user is re-read from the store (a suspension applies at once), and the handler then runs as that user,
 * so every permission check of the data layer works as it does for the site.
 */

const NO_STORE = { "Cache-Control": "no-store" };

export const reply = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: NO_STORE });

export const bearer = (req: Request): string | undefined => /^Bearer (\S+)$/.exec(req.headers.get("authorization") ?? "")?.[1];

type Context<P> = { params: Promise<P> };

export function mobileRoute<P = Record<string, never>>(handler: (req: NextRequest, params: P, user: SessionUser) => Promise<Response>) {
  return async (req: NextRequest, context: Context<P>): Promise<Response> => {
    try {
      const token = bearer(req);
      const decoded = token ? await verifyFirebaseToken(token) : null;
      if (!decoded) return reply({ code: "unauthorized" }, 401);
      const { users } = await getStore();
      const user = (await users.findOne({ firebaseUid: decoded.uid })) as UserRecord | null;
      if (!user) return reply({ code: "unauthorized" }, 401);
      if (user.status !== "active") return reply({ code: "suspended" }, 403);
      if (user.role !== "student") return reply({ code: "notStudent" }, 403);
      // Keyed by person, not by address: a whole classroom shares one IP.
      if (!(await rateLimit(`mobile:${user.id}`, 240, 60)).ok) return reply({ code: "rateLimited" }, 429);

      const actor: SessionUser = { id: user.id, name: user.name, email: user.email, role: user.role, hue: user.hue, avatar: user.avatar };
      const params = (await context?.params) as P;
      return await actorStore.run(actor, () => handler(req, params, actor));
    } catch (error) {
      if (error instanceof UnauthorizedError) return reply({ code: "unauthorized" }, 401);
      if (error instanceof ForbiddenError) return reply({ code: "forbidden" }, 403);
      if (error instanceof NotFoundError) return reply({ code: "notFound" }, 404);
      if (error instanceof HomeworkError) return reply({ code: error.code }, 409);
      if (error instanceof Error && error.name === "ExamError") return reply({ code: (error as Error & { code: string }).code }, 409);
      console.error("[mobile] request failed", error);
      return reply({ code: "server" }, 500);
    }
  };
}
