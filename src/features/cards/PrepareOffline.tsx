"use client";

import { useEffect, useState } from "react";
import { useI18n } from "@/components/layout/Providers";
import { withLocale } from "@/lib/i18n";

/**
 * Gets the study screen and today's cards onto the device while the student is looking at their overview with a
 * connection, so the first lesson on the bus does not need one. The study page loads invisibly in a frame and does what
 * it always does: fetches the cards into the device's storage and asks the service worker to keep the page and its files.
 * Skipped in development, without a service worker and for people who asked their browser to save data.
 */
export function PrepareOffline() {
  const { locale } = useI18n();
  const [go, setGo] = useState(false);

  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
    if (connection?.saveData) return;
    const timer = setTimeout(() => setGo(true), 1500);
    return () => clearTimeout(timer);
  }, []);

  if (!go) return null;
  return <iframe src={`${withLocale(locale, "/study")}?prepare=1`} title="" aria-hidden="true" tabIndex={-1} className="pointer-events-none absolute size-0 border-0 opacity-0" />;
}
