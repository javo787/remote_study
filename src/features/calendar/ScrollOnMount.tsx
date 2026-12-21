"use client";

import { useEffect } from "react";

/**
 * Opens a tall, scrollable grid at the part that matters (now, or the first class of the week) instead of at 07:00.
 * Runs once after the page is shown; does nothing without JavaScript, where the grid simply starts at the top.
 */
export function ScrollOnMount({ containerId, top }: { containerId: string; top: number }) {
  useEffect(() => {
    const el = document.getElementById(containerId);
    if (el) el.scrollTop = Math.max(0, top);
  }, [containerId, top]);
  return null;
}
