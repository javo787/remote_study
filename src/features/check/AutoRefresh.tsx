"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/**
 * Re-reads the page every so often while `active`, so the mentor watches the class finish without pressing anything.
 * It pauses while the tab is hidden and never runs on a closed check, to spare the room's weak connection.
 */
export function AutoRefresh({ active, everyMs = 15_000 }: { active: boolean; everyMs?: number }) {
  const router = useRouter();
  useEffect(() => {
    if (!active) return;
    const id = window.setInterval(() => {
      if (document.visibilityState === "visible") router.refresh();
    }, everyMs);
    return () => window.clearInterval(id);
  }, [active, everyMs, router]);
  return null;
}
