"use client";

import { Download, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useI18n } from "@/components/layout/Providers";
import { Button } from "@/components/ui/Button";
import { WELCOME_PARAM } from "@/lib/welcome";
import { AppTile, Benefits, IosSteps } from "./InstallParts";
import { shouldAutoOffer } from "./install-logic";
import { readMemory, updateMemory, useInstall } from "./useInstall";

const VISIT_FLAG = "anvil.pwa.visit";

/**
 * "Install the app" offer in the cabinet: a bottom sheet on a phone, a small card in the corner on a computer.
 * It opens by itself right after registration (the sign-up flows add ?welcome=1 to the first page), and later only
 * on the second visit and then with growing pauses; see shouldAutoOffer. The settings page always has the button too.
 */
export function InstallPrompt() {
  const { t } = useI18n();
  const p = t.pwa;
  const { mode, ready, install } = useInstall();
  const [open, setOpen] = useState(false);
  const justRegistered = useRef<boolean | null>(null);
  const handled = useRef(false);
  const dialog = useRef<HTMLElement>(null);

  // Once per page load: notice and clear ?welcome=1, and count the visit (once per browser session).
  useEffect(() => {
    if (justRegistered.current === null) {
      const url = new URL(window.location.href);
      justRegistered.current = url.searchParams.has(WELCOME_PARAM);
      if (justRegistered.current) {
        url.searchParams.delete(WELCOME_PARAM);
        window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
      }
    }
    try {
      if (!sessionStorage.getItem(VISIT_FLAG)) {
        sessionStorage.setItem(VISIT_FLAG, "1");
        updateMemory((m) => ({ ...m, visits: m.visits + 1 }));
      }
    } catch {
      // storage blocked: the offer only comes after registration then
    }
  }, []);

  // Decide, then wait a moment so the cabinet is on screen before the sheet slides in.
  useEffect(() => {
    if (!ready || handled.current) return;
    if (mode === "installed") {
      handled.current = true;
      return;
    }
    if (mode !== "native" && mode !== "ios") return; // may still change: the browser's install event can arrive late
    if (!shouldAutoOffer(readMemory(), justRegistered.current === true, Date.now())) {
      handled.current = true;
      return;
    }
    const timer = window.setTimeout(() => {
      handled.current = true;
      updateMemory((m) => ({ ...m, offeredAt: Date.now() }));
      setOpen(true);
    }, 1500);
    return () => window.clearTimeout(timer);
  }, [ready, mode]);

  const dismiss = () => {
    updateMemory((m) => ({ ...m, dismissed: m.dismissed + 1, lastDismissedAt: Date.now() }));
    setOpen(false);
  };

  // The sheet opens without a tap, so move focus into it; Escape closes it.
  useEffect(() => {
    if (!open) return;
    dialog.current?.querySelector<HTMLElement>("[data-autofocus]")?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      updateMemory((m) => ({ ...m, dismissed: m.dismissed + 1, lastDismissedAt: Date.now() }));
      setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  // The app may get installed (or the person left Safari for the app) while the sheet is open.
  useEffect(() => {
    if (open && (mode === "installed" || mode === "none" || mode === "ios-inapp")) setOpen(false);
  }, [open, mode]);

  if (!open) return null;

  const onInstall = async () => {
    const result = await install();
    if (result === "dismissed") dismiss();
    else setOpen(false); // accepted: the browser reports "appinstalled" and the memory is updated there
  };

  return (
    <>
      <button type="button" tabIndex={-1} aria-hidden="true" onClick={dismiss} className="fixed inset-0 z-40 cursor-default bg-black/45 backdrop-blur-[2px] sm:hidden" />
      <section
        ref={dialog}
        role="dialog"
        aria-labelledby="pwa-title"
        aria-describedby="pwa-desc"
        className="fixed inset-x-0 bottom-0 z-50 mx-auto w-full max-w-md rounded-t-[28px] bg-surface text-ink shadow-[0_-16px_48px_-16px_rgb(0_0_0/0.4)] ring-1 ring-line motion-safe:animate-sheet-up sm:inset-x-auto sm:bottom-6 sm:end-6 sm:mx-0 sm:w-[400px] sm:rounded-[24px] sm:shadow-[0_24px_60px_-20px_rgb(0_0_0/0.35)]"
      >
        <div className="px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-3 sm:p-6">
          <div aria-hidden="true" className="mx-auto mb-4 h-1 w-10 rounded-full bg-line sm:hidden" />
          <div className="flex items-start gap-3">
            <AppTile drop />
            <div className="min-w-0 flex-1 pt-1">
              <h2 id="pwa-title" className="text-lg font-semibold leading-snug">
                {p.title}
              </h2>
              <p id="pwa-desc" className="mt-1 text-sm text-muted">
                {mode === "ios" ? p.ios.why : p.subtitle}
              </p>
            </div>
            <button
              type="button"
              onClick={dismiss}
              aria-label={p.close}
              className="-me-2 -mt-1 grid size-10 shrink-0 place-items-center rounded-xl text-muted transition-colors hover:bg-raised hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
            >
              <X className="size-5" aria-hidden="true" />
            </button>
          </div>

          <div className="mt-5">{mode === "ios" ? <IosSteps /> : <Benefits />}</div>

          <div className="mt-5 grid gap-2">
            {mode === "ios" ? (
              <Button size="lg" data-autofocus onClick={dismiss}>
                {p.done}
              </Button>
            ) : (
              <>
                <Button size="lg" data-autofocus onClick={onInstall}>
                  <Download className="size-5" aria-hidden="true" />
                  {p.install}
                </Button>
                <Button variant="ghost" size="lg" onClick={dismiss}>
                  {p.later}
                </Button>
              </>
            )}
          </div>
        </div>
      </section>
    </>
  );
}
