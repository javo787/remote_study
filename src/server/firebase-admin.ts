import "server-only";
import type { App } from "firebase-admin/app";
import type { DecodedIdToken } from "firebase-admin/auth";
import type { Messaging } from "firebase-admin/messaging";
import { readFirebaseConfig } from "./firebase-config";

// firebase-admin is large; load it on first use so apps running without Firebase never pay for it.
const APP_NAME = "learnio";

function serviceAccount() {
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL?.trim();
  // The key is usually pasted with literal "\n" sequences.
  const privateKey = process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, "\n").trim();
  return clientEmail && privateKey ? { clientEmail, privateKey } : null;
}

async function adminApp(): Promise<App> {
  const { cert, getApps, initializeApp } = await import("firebase-admin/app");
  const existing = getApps().find((a) => a.name === APP_NAME);
  if (existing) return existing;
  const projectId = process.env.FIREBASE_PROJECT_ID?.trim() || readFirebaseConfig()?.projectId;
  const account = serviceAccount();
  // Verifying ID tokens needs only the project id; sending push needs a service account.
  return initializeApp({ projectId, ...(account && projectId ? { credential: cert({ projectId, ...account }) } : {}) }, APP_NAME);
}

/** Checks signature, expiry, audience and issuer. Null for anything that is not a valid token of this project. */
export async function verifyFirebaseToken(idToken: string): Promise<DecodedIdToken | null> {
  if (!readFirebaseConfig()) return null;
  try {
    const { getAuth } = await import("firebase-admin/auth");
    return await getAuth(await adminApp()).verifyIdToken(idToken);
  } catch {
    return null;
  }
}

/** Push needs the service account; without it notifications stay in-app only. */
export const canSendPush = () => readFirebaseConfig() !== null && serviceAccount() !== null;

export async function getAdminMessaging(): Promise<Messaging> {
  const { getMessaging } = await import("firebase-admin/messaging");
  return getMessaging(await adminApp());
}
