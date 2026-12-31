import "server-only";
import { invalidate } from "@/server/cache";
import { getStore, newId, patch } from "@/server/db";
import type { UserRecord } from "@/server/db/schema";
import { verifyFirebaseToken } from "@/server/firebase-admin";
import type { Role } from "@/types";

export interface FirebaseSignInInput {
  idToken: string;
  name?: string;
}

export type FirebaseSignIn =
  | { ok: true; user: { id: string; name: string; email: string; role: Role }; /** true only for the call that created the account */ created: boolean }
  | { ok: false; reason: "invalidToken" | "noEmail" | "suspended" | "emailTaken" };

/** Comma-separated emails that become admins on a verified Firebase sign-in (the only way to bootstrap one). */
const adminEmails = () =>
  new Set((process.env.ADMIN_EMAILS ?? "").split(",").map((e) => e.trim().toLowerCase()).filter(Boolean));

type NoAccount = { ok: false; reason: "noAccount" };

const cleanName = (raw: string | undefined) => raw?.replace(/\s+/g, " ").trim().slice(0, 120) || undefined;

/**
 * Turns a verified Firebase ID token into one of our users. Sessions and roles stay ours (Auth.js + MongoDB);
 * Firebase only proves who the person is.
 *
 *   1. known `firebaseUid`                      → that user
 *   2. same email, address verified by Firebase → link the existing account to this uid
 *   3. same email, NOT verified / already linked → refuse (otherwise anyone could claim someone else's address)
 *   4. no such user                              → create one (always a student: teaching is applied for and granted by an admin)
 *
 * With `create: false` step 4 answers `noAccount` instead: the mobile app signs people in, it does not register them.
 */
export function resolveFirebaseSignIn(input: FirebaseSignInInput): Promise<FirebaseSignIn>;
export function resolveFirebaseSignIn(input: FirebaseSignInInput, options: { create: false }): Promise<FirebaseSignIn | NoAccount>;
export async function resolveFirebaseSignIn(input: FirebaseSignInInput, options?: { create: false }): Promise<FirebaseSignIn | NoAccount> {
  const decoded = await verifyFirebaseToken(input.idToken);
  if (!decoded) return { ok: false, reason: "invalidToken" };
  const email = decoded.email?.trim().toLowerCase();
  if (!email) return { ok: false, reason: "noEmail" };

  const verified = decoded.email_verified === true;
  const makeAdmin = verified && adminEmails().has(email);
  const { users } = await getStore();

  let user = (await users.findOne({ firebaseUid: decoded.uid })) as UserRecord | null;
  let isNew = false;
  if (!user) {
    const byEmail = (await users.findOne({ email })) as UserRecord | null;
    if (byEmail) {
      if (!verified || byEmail.firebaseUid) return { ok: false, reason: "emailTaken" };
      await users.update({ id: byEmail.id }, patch({ firebaseUid: decoded.uid, verified: true }));
      user = { ...byEmail, firebaseUid: decoded.uid, verified: true };
    } else if (options?.create === false) {
      return { ok: false, reason: "noAccount" };
    } else {
      const created: UserRecord = {
        id: newId("u"),
        name: cleanName(input.name) ?? cleanName(decoded.name) ?? email.split("@")[0]!,
        email,
        role: makeAdmin ? "admin" : "student",
        firebaseUid: decoded.uid,
        verified,
        status: "active",
        joinedAt: new Date().toISOString(),
        hue: Math.floor(Math.random() * 360),
      };
      try {
        await users.insert(created);
        user = created;
        isNew = true;
        await invalidate("public:stats");
      } catch (err) {
        if ((err as { code?: number }).code !== 11000) throw err;
        // Lost a race against a parallel sign-in of the same person (or the same email).
        user = (await users.findOne({ firebaseUid: decoded.uid })) as UserRecord | null;
        if (!user) return { ok: false, reason: "emailTaken" };
      }
    }
  }

  if (user.status !== "active") return { ok: false, reason: "suspended" };

  const changes: Record<string, unknown> = {};
  if (verified && !user.verified) changes.verified = true;
  if (makeAdmin && user.role !== "admin") changes.role = "admin";
  if (Object.keys(changes).length) {
    await users.update({ id: user.id }, patch(changes));
    user = { ...user, ...changes } as UserRecord;
  }
  return { ok: true, user: { id: user.id, name: user.name, email: user.email, role: user.role }, created: isNew };
}
