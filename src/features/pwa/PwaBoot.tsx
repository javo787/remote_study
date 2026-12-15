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
      navigator.serviceWorker.register("/firebase-messaging-sw.js").catch(() => {});
    };
    if (document.readyState === "complete") register();
    else {
      window.addEventListener("load", register, { once: true });
      return () => window.removeEventListener("load", register);
    }
  }, []);
  return null;
}
