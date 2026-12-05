import { getFirebaseApp } from "@/features/auth/firebase/client";
import { pushConfigured, type FirebaseWebConfig } from "@/lib/firebase-config";
import type { Locale } from "@/types";
import { removePushTokenAction, savePushTokenAction } from "./actions";

/** Browser-side Web Push (FCM). Needs the VAPID key plus the sender id and app id for the service worker. */
export type PushStatus = "unavailable" | "unsupported" | "denied" | "off" | "on";

/** localStorage flag holding the id of the user who turned push on in this browser. */
const FLAG = "learnio.push";

const supported = () => typeof window !== "undefined" && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

const flag = {
  get: () => {
    try {
      return localStorage.getItem(FLAG);
    } catch {
      return null;
    }
  },
  set: (userId: string | null) => {
    try {
      if (userId) localStorage.setItem(FLAG, userId);
      else localStorage.removeItem(FLAG);
    } catch {
      // storage blocked — push still works for this visit
    }
  },
};

export function pushStatus(config: FirebaseWebConfig | null, userId: string): PushStatus {
  if (!pushConfigured(config)) return "unavailable";
  if (!supported()) return "unsupported";
  if (Notification.permission === "denied") return "denied";
  // Another account's choice on a shared browser does not count as this user's consent.
  return Notification.permission === "granted" && flag.get() === userId ? "on" : "off";
}

async function messagingFor(config: FirebaseWebConfig) {
  const [fm, app] = await Promise.all([import("firebase/messaging"), getFirebaseApp(config)]);
  if (!(await fm.isSupported())) return null;
  return { fm, messaging: fm.getMessaging(app) };
}

async function currentToken(config: FirebaseWebConfig): Promise<string | null> {
  const m = await messagingFor(config);
  if (!m) return null;
  const registration = await navigator.serviceWorker.register("/firebase-messaging-sw.js");
  await navigator.serviceWorker.ready;
  return m.fm.getToken(m.messaging, { vapidKey: config.vapidKey, serviceWorkerRegistration: registration });
}

/** Must run from a click: asks for permission, subscribes and hands the token to the server. */
export async function enablePush(config: FirebaseWebConfig, locale: Locale, userId: string): Promise<PushStatus | "failed"> {
  if ((await Notification.requestPermission()) !== "granted") return pushStatus(config, userId);
  const token = await currentToken(config);
  if (!token) return "unsupported";
  const saved = await savePushTokenAction(token, locale);
  if (!saved.ok) return "failed";
  flag.set(userId);
  return "on";
}

export async function disablePush(config: FirebaseWebConfig): Promise<void> {
  flag.set(null);
  if (Notification.permission !== "granted") return;
  const token = await currentToken(config);
  if (token) await removePushTokenAction(token);
  const m = await messagingFor(config);
  if (m) await m.fm.deleteToken(m.messaging).catch(() => {});
}

/** Silent, on every portal load: refreshes the token's expiry and re-binds it after a new sign-in. */
export async function syncPush(config: FirebaseWebConfig | null, locale: Locale, userId: string): Promise<void> {
  if (pushStatus(config, userId) !== "on" || !config) return;
  const token = await currentToken(config);
  if (token) await savePushTokenAction(token, locale);
}

/** Calls `onNew` when a push arrives while the tab is open (the OS does not show those). */
export async function listenForeground(config: FirebaseWebConfig | null, userId: string, onNew: () => void): Promise<() => void> {
  if (pushStatus(config, userId) !== "on" || !config) return () => {};
  const m = await messagingFor(config);
  return m ? m.fm.onMessage(m.messaging, onNew) : () => {};
}
