"use client";

import { useEffect } from "react";

/**
 * Registers the service worker (installed-app part + push) once the page has loaded, in production only.
 * The path keeps its old name: browsers already hold push subscriptions registered under it.
 */
export function PwaBoot() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    const register = () => {
      // `updateViaCache: "none"`: the scripts it imports (/pwa-sw.js, /cards-sync.js) are checked for changes like the worker itself.
      navigator.serviceWorker.register("/firebase-messaging-sw.js", { updateViaCache: "none" }).catch(() => {});
    };
    if (document.readyState === "complete") register();
    else {
      window.addEventListener("load", register, { once: true });
      return () => window.removeEventListener("load", register);
    }
  }, []);
  return null;
}
