/*
 * Anvil Academy: service worker part for the installed app.
 * Loaded by /firebase-messaging-sw.js (the one worker that controls the site), so push keeps working.
 *
 *  - makes the site installable;
 *  - keeps the files that never change (hashed scripts, styles, fonts, icons) on the phone, so the next visit
 *    on a weak connection does not download them again;
 *  - shows a friendly page instead of the browser's error when there is no internet.
 *
 * It never stores HTML pages, API answers or anything that depends on who is signed in.
 */
const VERSION = "v1";
const STATIC = "anvil-static-" + VERSION;
const IMAGES = "anvil-images-" + VERSION;
const SHELL = "anvil-shell-" + VERSION;
const OFFLINE_URL = "/offline.html";
const SHELL_FILES = [OFFLINE_URL, "/icons/icon-192.png", "/icons/icon-512.png"];
const MAX_STATIC = 200;
const MAX_IMAGES = 60;

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(SHELL).then((cache) => cache.addAll(SHELL_FILES)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  const keep = [STATIC, IMAGES, SHELL];
  event.waitUntil(
    caches
      .keys()
      .then((names) => Promise.all(names.filter((n) => n.startsWith("anvil-") && !keep.includes(n)).map((n) => caches.delete(n))))
      .then(() => self.clients.claim()),
  );
});

/** Oldest entries go first once a cache grows past `max`. */
async function trim(cache, max) {
  const keys = await cache.keys();
  for (let i = 0; i < keys.length - max; i++) await cache.delete(keys[i]);
}

async function cacheFirst(request, name, max) {
  const cache = await caches.open(name);
  const hit = await cache.match(request);
  if (hit) return hit;
  const response = await fetch(request);
  if (response.ok) {
    cache.put(request, response.clone()).then(() => trim(cache, max)).catch(() => {});
  }
  return response;
}

/** Answers from the phone at once and refreshes the copy in the background. */
async function staleWhileRevalidate(event, name, max) {
  const cache = await caches.open(name);
  const hit = await cache.match(event.request);
  const refresh = fetch(event.request)
    .then((response) => {
      if (response.ok) cache.put(event.request, response.clone()).then(() => trim(cache, max)).catch(() => {});
      return response;
    })
    .catch(() => null);
  if (hit) {
    event.waitUntil(refresh);
    return hit;
  }
  return (await refresh) || Response.error();
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  const path = url.pathname;
  if (path.startsWith("/api/")) return;

  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request).catch(() => caches.match(OFFLINE_URL).then((offline) => offline || Response.error())),
    );
    return;
  }
  if (path.startsWith("/_next/static/") || path.startsWith("/icons/")) {
    event.respondWith(cacheFirst(request, STATIC, MAX_STATIC));
    return;
  }
  if (path === "/_next/image") {
    event.respondWith(staleWhileRevalidate(event, IMAGES, MAX_IMAGES));
  }
});
