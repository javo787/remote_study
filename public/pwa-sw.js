/*
 * Anvil Academy: service worker part for the installed app.
 * Loaded by /firebase-messaging-sw.js (the one worker that controls the site), so push keeps working.
 *
 *  - makes the site installable;
 *  - keeps the files that never change (hashed scripts, styles, fonts, icons) on the phone, so the next visit
 *    on a weak connection does not download them again;
 *  - shows a friendly page instead of the browser's error when there is no internet;
 *  - lets a student study cards with no internet: keeps the study screen (/xx/study) and the files it needs, and sends
 *    the answers the device kept when there is a connection again (see cards-sync.js).
 *
 * It never stores API answers or anything that depends on who is signed in. The one HTML page it keeps, the study
 * screen, is the same for everybody: it is an empty shell that asks the server for the student's cards.
 */
const VERSION = "v2";
const STATIC = "anvil-static-" + VERSION;
const IMAGES = "anvil-images-" + VERSION;
const SHELL = "anvil-shell-" + VERSION;
/** The study screen and its files. Not trimmed, and not renamed with VERSION: it is replaced as a whole by the page. */
const STUDY = "anvil-study-v1";
const OFFLINE_URL = "/offline.html";
const SHELL_FILES = [OFFLINE_URL, "/icons/icon-192.png", "/icons/icon-512.png"];
const MAX_STATIC = 200;
const MAX_IMAGES = 60;
const MAX_STUDY_FILES = 150;
/** With a copy of the study screen on the phone, a network that does not answer for this long is treated as no network. */
const STUDY_NETWORK_MS = 4000;
const STUDY_PAGE = /^\/(en|ru|tg|uz)\/study\/?$/;
const SYNC_TAG = "anvil-cards-outbox";

try {
  importScripts("/cards-sync.js");
} catch (error) {
  // Without it the page still sends the answers itself; only sending in the background is lost.
}

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(SHELL).then((cache) => cache.addAll(SHELL_FILES)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  const keep = [STATIC, IMAGES, SHELL, STUDY];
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

const offlinePage = () => caches.match(OFFLINE_URL).then((offline) => offline || Response.error());

/** The study screen is stored under one key whatever the query string (?deck=...). */
const studyKey = (url) => new URL(url.pathname.replace(/\/$/, ""), url.origin).href;

/**
 * The study screen: the network first, so a new version arrives when there is a connection, and the copy on the
 * phone when there is none (or when the network is so slow that the student would sit in front of a blank page).
 */
async function studyPage(event) {
  const url = new URL(event.request.url);
  const key = studyKey(url);
  const cache = await caches.open(STUDY);
  const network = fetch(event.request).then((response) => {
    if (response.ok) cache.put(key, response.clone()).catch(() => {});
    return response;
  });
  const copy = await cache.match(key);
  if (!copy) return network.catch(offlinePage);
  event.waitUntil(network.catch(() => {}));
  const slow = new Promise((resolve) => setTimeout(() => resolve(null), STUDY_NETWORK_MS));
  // A server or a proxy that is in trouble answers 5xx: the copy on the phone is better than that page.
  const answered = network.then((response) => (response.status < 500 ? response : null)).catch(() => null);
  return (await Promise.race([answered, slow])) || copy;
}

/** A file of the study screen, if the phone was told to keep it. */
async function keptFile(request) {
  const cache = await caches.open(STUDY);
  return cache.match(request);
}

/**
 * The study screen asks to be kept: its own address and the files it loaded. What an older build kept and the page no
 * longer uses is dropped, so the copy of the screen and the files it needs belong together. That happens only once
 * everything the page needs is on the phone: a connection that dies half way must not take the old copy away too.
 */
async function keepForOffline(page, files) {
  const cache = await caches.open(STUDY);
  const wanted = new Set([studyKey(new URL(page, self.location.origin)), ...files.map((f) => new URL(f, self.location.origin).href)]);
  let complete = true;
  await Promise.all(
    [...wanted].map(async (href) => {
      if (await cache.match(href)) return;
      const response = await fetch(href, { credentials: "same-origin" }).catch(() => null);
      if (response && response.ok) await cache.put(href, response);
      else complete = false;
    }),
  );
  if (!complete) return;
  for (const request of await cache.keys()) {
    if (!wanted.has(request.url)) await cache.delete(request);
  }
}

/** A built file of this site (script, style, font), as the study screen lists them. */
function isBuiltFile(file) {
  if (typeof file !== "string" || file.length > 400 || !file.startsWith("/_next/static/")) return false;
  try {
    const url = new URL(file, self.location.origin);
    return url.origin === self.location.origin && url.pathname.startsWith("/_next/static/");
  } catch (error) {
    return false;
  }
}

self.addEventListener("message", (event) => {
  const data = event.data;
  if (!data || data.type !== "keep-offline") return;
  const { page, files } = data;
  // Only what belongs to the study screen: a page asking for more would be filling the phone with whatever it likes.
  // A malformed list is not an empty one: that would make the worker drop every file it holds.
  if (typeof page !== "string" || !STUDY_PAGE.test(page) || !Array.isArray(files) || files.length > MAX_STUDY_FILES || !files.every(isBuiltFile)) return;
  event.waitUntil(keepForOffline(page, files).catch(() => {}));
});

self.addEventListener("sync", (event) => {
  if (event.tag === SYNC_TAG && typeof self.flushCardsOutbox === "function") event.waitUntil(self.flushCardsOutbox());
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  const path = url.pathname;
  if (path.startsWith("/api/")) return;

  if (request.mode === "navigate") {
    if (STUDY_PAGE.test(path)) {
      event.respondWith(studyPage(event));
      return;
    }
    event.respondWith(fetch(request).catch(offlinePage));
    return;
  }
  if (path.startsWith("/_next/static/") || path.startsWith("/icons/")) {
    event.respondWith(keptFile(request).then((kept) => kept || cacheFirst(request, STATIC, MAX_STATIC)));
    return;
  }
  if (path === "/_next/image") {
    event.respondWith(staleWhileRevalidate(event, IMAGES, MAX_IMAGES));
  }
});
