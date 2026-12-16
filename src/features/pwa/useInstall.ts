"use client";

import { useCallback, useEffect, useState } from "react";
import { EMPTY_MEMORY, parseMemory, resolveMode, type InstallMemory, type InstallMode } from "./install-logic";

/** The browser's own install dialog, kept by the tiny script in <head> (it fires before React is ready). */
interface InstallEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}
declare global {
  interface Window {
    __anvilBip?: InstallEvent;
  }
}

/** Runs before the page is interactive: the browser fires this event once and never again. */
export const CAPTURE_SCRIPT =
  'window.addEventListener("beforeinstallprompt",function(e){e.preventDefault();window.__anvilBip=e;window.dispatchEvent(new Event("anvil:bip"))});' +
  'window.addEventListener("appinstalled",function(){window.__anvilBip=undefined});';

const KEY = "anvil.pwa";

export function readMemory(): InstallMemory {
  try {
    return parseMemory(localStorage.getItem(KEY));
  } catch {
    return { ...EMPTY_MEMORY };
  }
}

export function updateMemory(change: (m: InstallMemory) => InstallMemory): InstallMemory {
  const next = change(readMemory());
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // storage blocked: the offer just comes back next time
  }
  return next;
}

const standalone = () => window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;

function currentMode(): InstallMode {
  return resolveMode({
    standalone: standalone(),
    hasPrompt: Boolean(window.__anvilBip),
    userAgent: navigator.userAgent,
    platform: navigator.platform,
    maxTouchPoints: navigator.maxTouchPoints ?? 0,
  });
}

/** What this browser can do about installing, kept up to date as the browser reports it. `ready` is false until the first look. */
export function useInstall() {
  const [mode, setMode] = useState<InstallMode>("none");
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const refresh = () => {
      setMode(currentMode());
      setReady(true);
    };
    const installed = () => {
      updateMemory((m) => ({ ...m, installed: true }));
      refresh();
    };
    refresh();
    // A person who installed earlier and opens the site in a normal tab is not "installed" here, so trust the memory only inside the app.
    if (standalone()) updateMemory((m) => (m.installed ? m : { ...m, installed: true }));
    const media = window.matchMedia("(display-mode: standalone)");
    window.addEventListener("anvil:bip", refresh);
    window.addEventListener("appinstalled", installed);
    media.addEventListener("change", refresh);
    return () => {
      window.removeEventListener("anvil:bip", refresh);
      window.removeEventListener("appinstalled", installed);
      media.removeEventListener("change", refresh);
    };
  }, []);

  /** Opens the browser's install dialog. Must be called from a tap. */
  const install = useCallback(async (): Promise<"accepted" | "dismissed" | "unavailable"> => {
    const event = window.__anvilBip;
    if (!event) return "unavailable";
    try {
      await event.prompt();
      const { outcome } = await event.userChoice;
      // One dialog per event: the browser hands out a fresh one later if the person declined.
      window.__anvilBip = undefined;
      setMode(currentMode());
      return outcome;
    } catch {
      return "unavailable";
    }
  }, []);

  return { mode, ready, install };
}
