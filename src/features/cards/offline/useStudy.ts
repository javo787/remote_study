"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { postCards } from "./api";
import { registerBackgroundSync, withLock } from "./background";
import { StudyController, type Snapshot } from "./controller";
import { openStore } from "./idb-store";
import { readUid, rememberUid } from "./identity";
import { SafeStore } from "./safe-store";

const never = () => () => {};
const nothing = () => null;

/** What the page tells the controller about the connection and about itself. Returns the way to stop listening. */
function attach(controller: StudyController): () => void {
  const online = () => controller.resume();
  const offline = () => controller.lost();
  const shown = () => {
    if (document.visibilityState === "visible") {
      if (navigator.onLine !== false) controller.resume();
    } else {
      // A phone may never say goodbye to a tab that is put away: hand over what there is while the page is still running.
      void controller.flush();
    }
  };
  const restored = (event: PageTransitionEvent) => {
    if (event.persisted && navigator.onLine !== false) controller.resume();
  };
  const leaving = () => controller.beacon();
  // The service worker sent the outbox while the page was open (Background Sync): bring the numbers up to date.
  const worker = (event: MessageEvent) => {
    if ((event.data as { type?: string } | null)?.type === "cards-synced") controller.resume();
  };

  window.addEventListener("online", online);
  window.addEventListener("offline", offline);
  window.addEventListener("pageshow", restored);
  window.addEventListener("pagehide", leaving);
  document.addEventListener("visibilitychange", shown);
  navigator.serviceWorker?.addEventListener("message", worker);
  if (navigator.onLine === false) controller.lost();

  return () => {
    window.removeEventListener("online", online);
    window.removeEventListener("offline", offline);
    window.removeEventListener("pageshow", restored);
    window.removeEventListener("pagehide", leaving);
    document.removeEventListener("visibilitychange", shown);
    navigator.serviceWorker?.removeEventListener("message", worker);
  };
}

/**
 * The study screen's state. The controller (see controller.ts) does the work; this opens the device's storage, starts it,
 * and keeps it informed. `snapshot` is `null` until the storage is open, which takes a moment.
 */
export function useStudy(deckId?: string): { controller: StudyController | null; snapshot: Snapshot | null } {
  const [controller, setController] = useState<StudyController | null>(null);

  useEffect(() => {
    let alive = true;
    let detach = () => {};
    let created: { controller: StudyController; store: SafeStore } | null = null;

    openStore().then((raw) => {
      if (!alive) {
        raw.close();
        return;
      }
      const store = new SafeStore(raw);
      const next = new StudyController({ store, post: postCards, uidHint: readUid, remember: rememberUid, registerSync: registerBackgroundSync, lock: withLock, deckId });
      created = { controller: next, store };
      detach = attach(next);
      setController(next);
      void next.start();
    });

    return () => {
      alive = false;
      detach();
      created?.controller.stop();
      created?.store.close();
      setController(null);
    };
  }, [deckId]);

  const snapshot = useSyncExternalStore(controller?.subscribe ?? never, controller?.getSnapshot ?? nothing, nothing);
  return { controller, snapshot };
}
