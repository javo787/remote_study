import "server-only";
import { connection } from "next/server";
import type { FirebaseWebConfig } from "@/lib/firebase-config";

const env = (name: string) => process.env[name]?.trim() || undefined;

/**
 * Firebase is on when the web API key and project id are set; otherwise the app keeps its local
 * email + password sign-in (and the demo accounts), so nothing needs a Firebase project to run.
 */
export function readFirebaseConfig(): FirebaseWebConfig | null {
  const apiKey = env("NEXT_PUBLIC_FIREBASE_API_KEY");
  const projectId = env("NEXT_PUBLIC_FIREBASE_PROJECT_ID") ?? env("FIREBASE_PROJECT_ID");
  if (!apiKey || !projectId) return null;
  return {
    apiKey,
    projectId,
    authDomain: env("NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN") ?? `${projectId}.firebaseapp.com`,
    appId: env("NEXT_PUBLIC_FIREBASE_APP_ID"),
    messagingSenderId: env("NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID"),
    vapidKey: env("NEXT_PUBLIC_FIREBASE_VAPID_KEY"),
  };
}

/**
 * For Server Components: reads the config per request instead of at build time, so one Docker image
 * works for any project (NEXT_PUBLIC_* values would otherwise be frozen into the build).
 */
export async function getFirebaseWebConfig(): Promise<FirebaseWebConfig | null> {
  await connection();
  return readFirebaseConfig();
}

/** Local email + password sign-in exists only while Firebase is off. */
export const localAuthEnabled = () => readFirebaseConfig() === null;
