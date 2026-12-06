"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { HEARTBEAT_MS } from "@/lib/usage";

const randomId = () => {
  const bytes = crypto.getRandomValues(new Uint8Array(12));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
};

/**
 * Measures how long the portal is actively used: a small beat every 30 s while this tab is visible, plus one
 * when the page changes (so the time goes to the section it was spent in) and one when the tab is hidden.
 * Sends the path and device class only — no page content, no keystrokes. Renders nothing.
 */
export function ActivityTracker() {
  const pathname = usePathname();
  const path = useRef(pathname);
  const session = useRef<string>("");

  useEffect(() => {
    const id = (session.current = randomId());
    const device = () => (window.innerWidth < 768 ? "m" : "d");
    const send = (p: string, fresh = false, unloading = false) => {
      const payload = JSON.stringify({ s: id, p, d: device(), ...(fresh ? { f: 1 } : {}) });
      if (unloading && navigator.sendBeacon?.("/api/activity", new Blob([payload], { type: "application/json" }))) return;
      void fetch("/api/activity", { method: "POST", headers: { "content-type": "application/json" }, body: payload, keepalive: true }).catch(() => {});
    };

    let timer: ReturnType<typeof setInterval> | undefined;
    const start = () => {
      send(path.current, true); // starts the clock; the time the tab was away is not counted
      timer ??= setInterval(() => send(path.current), HEARTBEAT_MS);
    };
    const stop = (unloading = false) => {
      clearInterval(timer);
      timer = undefined;
      send(path.current, false, unloading); // account for the time since the last beat
    };
    const onVisibility = () => (document.visibilityState === "visible" ? start() : stop(true));

    if (document.visibilityState === "visible") start();
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      clearInterval(timer);
    };
  }, []);

  // Navigating inside the portal: the time so far belongs to the page being left.
  useEffect(() => {
    if (path.current === pathname) return;
    if (session.current && document.visibilityState === "visible") {
      void fetch("/api/activity", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ s: session.current, p: path.current, d: window.innerWidth < 768 ? "m" : "d" }),
        keepalive: true,
      }).catch(() => {});
    }
    path.current = pathname;
  }, [pathname]);

  return null;
}
