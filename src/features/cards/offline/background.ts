/** Tag of the Background Sync registration; `public/pwa-sw.js` listens for it. */
export const SYNC_TAG = "anvil-cards-outbox";

/** Name of the lock that keeps the page and the service worker from sending the same answers at the same time. */
export const lockName = (uid: string) => `anvil-cards-sync:${uid}`;

/**
 * Asks the browser to wake the service worker and send the outbox as soon as there is a connection, even if the page
 * has been closed by then. Only some browsers can (Chrome and its relatives); elsewhere the page sends what is left
 * the next time it opens.
 */
export function registerBackgroundSync(): void {
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return;
  navigator.serviceWorker.ready
    .then((registration) => (registration as ServiceWorkerRegistration & { sync?: { register(tag: string): Promise<void> } }).sync?.register(SYNC_TAG))
    .catch(() => {});
}

/** Runs `work` while holding the lock; `"busy"` when somebody else (the service worker) has it. Without Web Locks it just runs. */
export async function withLock<T>(name: string, work: () => Promise<T>): Promise<T | "busy"> {
  const locks = typeof navigator === "undefined" ? undefined : navigator.locks;
  if (!locks) return work();
  return locks.request(name, { ifAvailable: true }, async (lock) => (lock ? work() : "busy"));
}
