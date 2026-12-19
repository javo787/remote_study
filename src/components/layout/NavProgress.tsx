"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { navigationTarget } from "@/lib/nav-track";

type Phase = "idle" | "running" | "done";

/** A move that never lands (no signal, server error) must not leave the bar crawling for ever. */
const GIVE_UP_MS = 20_000;
/** Time for the bar to fill and fade once the new page is there (see `.nav-progress` in globals.css). */
const FADE_MS = 450;

/**
 * A thin bar at the top of the screen that starts on the tap, not when the server answers.
 *
 * The app router cannot show anything for a page it has not received yet, so on a slow connection a tap used to leave
 * the screen untouched for seconds. This listens for the tap itself (no network needed), runs the bar, and finishes it
 * when the address changes. Everything it draws is `transform`/`opacity`, so it stays smooth on weak phones.
 */
export function NavProgress() {
  const pathname = usePathname();
  const [phase, setPhase] = useState<Phase>("idle");
  const running = useRef(false);
  const seen = useRef(pathname);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);

  const later = (fn: () => void, ms: number) => {
    timers.current.push(setTimeout(fn, ms));
  };
  const clearTimers = () => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
  };

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      const anchor = e.target instanceof Element ? (e.target.closest("a[href]") as HTMLAnchorElement | null) : null;
      if (!navigationTarget(e, anchor, { origin: location.origin, pathname: location.pathname })) return;
      // From now on a page change is the visitor's own doing, so it may be animated (never the first paint).
      document.documentElement.dataset.nav = "client";
      clearTimers();
      running.current = true;
      setPhase("running");
      later(() => {
        running.current = false;
        setPhase("idle");
      }, GIVE_UP_MS);
    };
    // Capture phase: runs even when something between the link and the document stops the click from bubbling.
    window.addEventListener("click", onClick, { capture: true });
    return () => {
      window.removeEventListener("click", onClick, { capture: true });
      clearTimers();
    };
  }, []);

  useEffect(() => {
    if (pathname === seen.current) return;
    seen.current = pathname;
    if (!running.current) return;
    running.current = false;
    clearTimers();
    setPhase("done");
    later(() => setPhase("idle"), FADE_MS);
  }, [pathname]);

  if (phase === "idle") return null;
  return <div aria-hidden="true" data-nav-progress data-phase={phase} className="nav-progress" />;
}
