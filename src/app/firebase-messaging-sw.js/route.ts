import { readFirebaseConfig } from "@/server/firebase-config";

export const dynamic = "force-dynamic";

/** Keep in step with the `firebase` version in package.json (the compat bundles are hosted per version). */
const SDK = "13.4.0";

/**
 * The site's one service worker, served at the root so it controls the whole origin. (The file name stays as it is:
 * browsers already hold push subscriptions registered under it.) It does two jobs:
 *  1. the installed-app part (offline page, cached static files), loaded from /pwa-sw.js;
 *  2. Firebase Cloud Messaging: the web config is injected from the environment at request time, so the same image
 *     works for any project. The server sends data-only messages; the worker turns them into notifications and opens
 *     the link on click.
 * Without Firebase configured the worker is still served, with the first part only.
 */
const PWA = `importScripts("/pwa-sw.js");\n`;
const JS = { "Content-Type": "text/javascript; charset=utf-8", "Cache-Control": "no-cache" };

export function GET() {
  const config = readFirebaseConfig();
  if (!config?.messagingSenderId || !config.appId) return new Response(`${PWA}// Firebase messaging is not configured`, { headers: JS });

  const { apiKey, authDomain, projectId, appId, messagingSenderId } = config;
  // A blocked or slow Google host must not take the installed-app part down with it, hence the try/catch.
  const script = `${PWA}
try {
  importScripts("https://www.gstatic.com/firebasejs/${SDK}/firebase-app-compat.js");
  importScripts("https://www.gstatic.com/firebasejs/${SDK}/firebase-messaging-compat.js");

  firebase.initializeApp(${JSON.stringify({ apiKey, authDomain, projectId, appId, messagingSenderId })});
  const messaging = firebase.messaging();

  messaging.onBackgroundMessage((payload) => {
    const d = payload.data || {};
    if (!d.title) return;
    return self.registration.showNotification(d.title, { body: d.body || "", icon: "/icons/icon-192.png", data: { url: d.url || "/" }, tag: d.tag || undefined });
  });
} catch (e) {
  // push is unavailable until the Google script can be loaded
}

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
  return new Response(script, { headers: JS });
}
