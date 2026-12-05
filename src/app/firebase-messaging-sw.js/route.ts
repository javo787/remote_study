import { readFirebaseConfig } from "@/server/firebase-config";

export const dynamic = "force-dynamic";

/** Keep in step with the `firebase` version in package.json (the compat bundles are hosted per version). */
const SDK = "13.4.0";

/**
 * Service worker for Firebase Cloud Messaging, served at the root so it can control the whole origin.
 * The web config is injected from the environment at request time — the same image works for any project.
 * The server sends data-only messages; this worker turns them into notifications and opens the link on click.
 */
export function GET() {
  const config = readFirebaseConfig();
  if (!config?.messagingSenderId || !config.appId) return new Response("// Firebase messaging is not configured", { status: 404, headers: { "Content-Type": "text/javascript" } });

  const { apiKey, authDomain, projectId, appId, messagingSenderId } = config;
  const script = `
importScripts("https://www.gstatic.com/firebasejs/${SDK}/firebase-app-compat.js");
importScripts("https://www.gstatic.com/firebasejs/${SDK}/firebase-messaging-compat.js");

firebase.initializeApp(${JSON.stringify({ apiKey, authDomain, projectId, appId, messagingSenderId })});
const messaging = firebase.messaging();

messaging.onBackgroundMessage((payload) => {
  const d = payload.data || {};
  if (!d.title) return;
  return self.registration.showNotification(d.title, { body: d.body || "", data: { url: d.url || "/" }, tag: d.url || undefined });
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = new URL((event.notification.data && event.notification.data.url) || "/", self.location.origin).href;
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
      for (const c of list) {
        if (new URL(c.url).origin === self.location.origin && "focus" in c) return c.navigate(url).then((w) => w && w.focus());
      }
      return self.clients.openWindow(url);
    }),
  );
});
`;
  return new Response(script, { headers: { "Content-Type": "text/javascript; charset=utf-8", "Cache-Control": "no-cache" } });
}
