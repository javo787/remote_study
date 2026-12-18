/** The most files the service worker accepts in one request (keep in step with MAX_STUDY_FILES in public/pwa-sw.js). */
const MAX_FILES = 150;

/** Addresses of the built files this page has loaded so far: scripts, styles, fonts. */
export function loadedBuildFiles(): string[] {
  const found = new Set<string>();
  for (const entry of performance.getEntriesByType("resource")) {
    try {
      const url = new URL(entry.name);
      if (url.origin === location.origin && url.pathname.startsWith("/_next/static/")) found.add(url.pathname + url.search);
    } catch {
      /* not an address */
    }
  }
  return [...found].slice(0, MAX_FILES);
}

/**
 * Asks the service worker to keep this page and the files it needs, so it opens without a connection. The worker keeps
 * them anyway while the page loads (see pwa-sw.js); this is the safety net that is not trimmed. Nothing happens in a
 * browser without a service worker, or where none is registered (development).
 */
export function keepStudyOffline(): void {
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return;
  const files = loadedBuildFiles();
  navigator.serviceWorker.ready
    .then((registration) => registration.active?.postMessage({ type: "keep-offline", page: location.pathname, files }))
    .catch(() => {});
}

/** Once the page has settled: the list of files is only complete after the load event, and the fonts come last. */
export function keepStudyOfflineSoon(): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const run = () => {
    timer = setTimeout(keepStudyOffline, 2000);
  };
  if (document.readyState === "complete") run();
  else window.addEventListener("load", run, { once: true });
  return () => {
    window.removeEventListener("load", run);
    if (timer) clearTimeout(timer);
  };
}
