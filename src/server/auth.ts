import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import NextAuth, { type NextAuthConfig } from "next-auth";
import Credentials from "next-auth/providers/credentials";
import { z } from "zod";
import { can, homeForRole, type Permission } from "@/lib/rbac";
import { withLocale } from "@/lib/i18n";
import type { Locale, Role } from "@/types";
import { getStore } from "@/server/db";
import type { UserRecord } from "@/server/db/schema";
import { localAuthEnabled } from "@/server/firebase-config";
import { resolveFirebaseSignIn } from "@/server/firebase-auth";
import { verifyPassword } from "@/server/password";
import { actorStore } from "@/server/actor";
import { ForbiddenError, UnauthorizedError } from "@/server/errors";

const credentialsSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(1),
});

const firebaseSchema = z.object({
  idToken: z.string().min(20).max(8000),
  name: z.string().max(200).optional().catch(undefined),
});

const secret =
  process.env.AUTH_SECRET ??
  // Local development only. Production must set AUTH_SECRET (see .env.example).
  (process.env.NODE_ENV !== "production" ? "learnio-dev-secret-do-not-use-in-production" : undefined);

export const authConfig: NextAuthConfig = {
  secret,
  trustHost: true,
  session: { strategy: "jwt", maxAge: 60 * 60 * 24 * 7 },
  pages: { signIn: "/auth/login" },
  providers: [
    // Exactly one way in: Firebase when it is configured, the local password store otherwise.
    ...(localAuthEnabled()
      ? [
          Credentials({
            credentials: { email: {}, password: {} },
            async authorize(raw) {
              const parsed = credentialsSchema.safeParse(raw);
              if (!parsed.success) return null;
              const { users } = await getStore();
              const user = await users.findOne({ email: parsed.data.email.toLowerCase() });
              if (!user || user.status !== "active") return null;
              if (!verifyPassword(parsed.data.password, user.passwordHash)) return null;
              return { id: user.id, name: user.name, email: user.email, role: user.role };
            },
          }),
        ]
      : [
          Credentials({
            id: "firebase",
            name: "Firebase",
            credentials: { idToken: {}, role: {}, name: {} },
            async authorize(raw) {
              const parsed = firebaseSchema.safeParse(raw);
              if (!parsed.success) return null;
              const result = await resolveFirebaseSignIn(parsed.data);
              return result.ok ? result.user : null;
            },
          }),
        ]),
  ],
  callbacks: {
    jwt({ token, user }) {
      if (user) {
        token.uid = user.id;
        token.role = user.role;
      }
      return token;
    },
    session({ session, token }) {
      if (token.uid) session.user.id = token.uid;
      if (token.role) session.user.role = token.role;
      return session;
    },
  },
};

export const { handlers, auth, signIn, signOut } = NextAuth(authConfig);

/* -------------------------------------------------------------------------- */
/* Session helpers                                                            */
/* -------------------------------------------------------------------------- */

/** What the UI is allowed to know about the signed-in user. Never includes the password hash. */
export interface SessionUser {
  id: string;
  name: string;
  email: string;
  role: Role;
  hue: number;
  avatar?: string;
  headline?: string;
}

function toSessionUser(u: UserRecord): SessionUser {
  return { id: u.id, name: u.name, email: u.email, role: u.role, hue: u.hue, avatar: u.avatar, headline: u.headline };
}

/**
 * The signed-in user, re-read from the data store on every request so a role change or
 * suspension takes effect immediately instead of waiting for the JWT to expire.
 */
const userOfSession = cache(async (): Promise<SessionUser | null> => {
  const session = await auth();
  const id = session?.user?.id;
  if (!id) return null;
  const { users } = await getStore();
  const user = (await users.findOne({ id }, { fields: ["id", "name", "email", "role", "hue", "avatar", "headline", "status"] })) as UserRecord | null;
  if (!user || user.status !== "active") return null;
  return toSessionUser(user);
});

/** The mobile app's user when its route set one (already checked there), otherwise the cookie session's. */
export const getCurrentUser = async (): Promise<SessionUser | null> => actorStore.getStore() ?? userOfSession();

/** For layouts/pages: redirects to the login page when there is no valid session. */
export const verifySession = cache(async (locale: Locale): Promise<SessionUser> => {
  const user = await getCurrentUser();
  if (!user) redirect(withLocale(locale, "/auth/login"));
  return user;
});

/** For layouts/pages: sends users without the right role to their own home. */
export async function requireRole(roles: readonly Role[], locale: Locale): Promise<SessionUser> {
  const user = await verifySession(locale);
  if (!roles.includes(user.role)) redirect(withLocale(locale, homeForRole(user.role)));
  return user;
}

export function hasPermission(user: Pick<SessionUser, "role"> | null | undefined, permission: Permission): boolean {
  return can(user?.role, permission);
}

/** For the DAL and Server Actions: throws instead of redirecting. */
export async function assertPermission(permission: Permission): Promise<SessionUser> {
  const user = await getCurrentUser();
  if (!user) throw new UnauthorizedError();
  if (!can(user.role, permission)) throw new ForbiddenError();
  return user;
}
