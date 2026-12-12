"use client";

// Ported from javo787/active_study. The detection is the same; what happens with a violation is up to the caller,
// which sends it to the server (the server keeps the log and decides when the test stops).

import { useCallback, useEffect, useRef, useState } from "react";
import {
  GuardReason,
  WindowMetrics,
  checkWindow,
  graceFor,
  guardedShortcut,
  isEditingText,
  newWindowWatch,
  reasonForCause,
} from "@/lib/exam/guard";

interface UseProctoringProps {
  /** Watch only while the questions are on screen and the test asks for it. */
  active: boolean;
  graceMs?: number;
  onViolation: (reason: GuardReason) => void;
  /** Copy, paste or the context menu was stopped. */
  onBlocked: () => void;
}

/** Why the page is not in the state of an exam being taken. Any of them covers the questions. */
type AwayCause = "hidden" | "unfocused" | "shrunk";

export interface ProctoringState {
  /** The questions must not be shown: the page is hidden, split, small, unfocused, or a screenshot or print was tried. */
  covered: boolean;
  reason: GuardReason | null;
  /** Look at the window again now (the "back to the exam" button of the cover). */
  recheck: () => void;
}

/** How long the cover stays after a screenshot or print key, so that a held key does not show the exam in between. */
const FLASH_MS = 2500;
/** The same key chord must not count twice (keydown and keyup, key repeat). */
const HARD_VIOLATION_GAP_MS = 3000;
/** Safety net for platforms that do not tell the page about a split screen or an overlay. */
const POLL_MS = 1000;

export function useProctoring({ active: watching, graceMs = 3000, onViolation, onBlocked }: UseProctoringProps): ProctoringState {
  const onViolationRef = useRef(onViolation);
  const onBlockedRef = useRef(onBlocked);
  const lastNoticeRef = useRef(0);
  const recheckRef = useRef<() => void>(() => {});
  const [cover, setCover] = useState<{ covered: boolean; reason: GuardReason | null }>({ covered: false, reason: null });

  useEffect(() => {
    onViolationRef.current = onViolation;
    onBlockedRef.current = onBlocked;
  }, [onViolation, onBlocked]);

  useEffect(() => {
    if (!watching) return;
    // ---- Being away: the page is hidden, another window or panel took the focus, or the window is split or small.
    // One stretch of being away is one violation however many of these happen in it, counted when it has lasted
    // longer than the grace time (so a notification pulled down for a moment is not held against the student), and
    // the questions are covered for the whole stretch.
    const causes = new Set<AwayCause>();
    let episodeReason: GuardReason | null = null;
    let episodeTimer: ReturnType<typeof setTimeout> | null = null;
    let episodeCounted = false;
    let flashReason: GuardReason | null = null;
    let flashTimer: ReturnType<typeof setTimeout> | null = null;
    let lastHardAt = 0;

    const publish = () => {
      const covered = causes.size > 0 || flashReason !== null;
      const reason = flashReason ?? episodeReason;
      setCover(prev => (prev.covered === covered && prev.reason === (covered ? reason : null) ? prev : { covered, reason: covered ? reason : null }));
    };

    const startEpisode = (cause: AwayCause) => {
      episodeReason = reasonForCause(cause);
      episodeCounted = false;
      if (episodeTimer) clearTimeout(episodeTimer);
      episodeTimer = setTimeout(() => {
        episodeTimer = null;
        if (causes.size === 0 || episodeCounted) return;
        episodeCounted = true;
        onViolationRef.current(episodeReason ?? "left_exam_area");
      }, graceFor(cause, graceMs));
    };

    const endEpisode = () => {
      if (episodeTimer) clearTimeout(episodeTimer);
      episodeTimer = null;
      episodeReason = null;
      episodeCounted = false;
    };

    const setCause = (cause: AwayCause, on: boolean) => {
      if (on === causes.has(cause)) return;
      const wasAway = causes.size > 0;
      if (on) causes.add(cause);
      else causes.delete(cause);
      if (!wasAway && causes.size > 0) startEpisode(cause);
      if (wasAway && causes.size === 0) endEpisode();
      publish();
    };

    // The focus is trusted only after it was seen once: some in-app browsers never report it, and the student must
    // not be locked out of the exam by that.
    let focusSeen = typeof document.hasFocus === "function" && document.hasFocus();
    let watch = newWindowWatch();

    const metrics = (): WindowMetrics => ({
      outerWidth: window.outerWidth,
      outerHeight: window.outerHeight,
      innerWidth: window.innerWidth,
      innerHeight: window.innerHeight,
      availWidth: window.screen?.availWidth ?? 0,
      availHeight: window.screen?.availHeight ?? 0,
      devicePixelRatio: window.devicePixelRatio || 1,
      availLeft: (window.screen as Screen & { availLeft?: number })?.availLeft,
      availTop: (window.screen as Screen & { availTop?: number })?.availTop,
    });

    const check = () => {
      setCause("hidden", document.visibilityState === "hidden");

      const focused = typeof document.hasFocus === "function" ? document.hasFocus() : true;
      if (focused) focusSeen = true;
      setCause("unfocused", focusSeen && !focused);

      const result = checkWindow(watch, metrics(), { editing: isEditingText(document.activeElement) });
      watch = result.watch;
      setCause("shrunk", result.shrunk);
    };
    recheckRef.current = () => {
      try { window.focus(); } catch { /* not allowed everywhere */ }
      check();
    };

    // ---- Screenshot and print keys: counted at once, the cover stays for a moment.
    const hardViolation = (reason: GuardReason) => {
      const now = Date.now();
      if (now - lastHardAt < HARD_VIOLATION_GAP_MS) return;
      lastHardAt = now;
      flashReason = reason;
      if (flashTimer) clearTimeout(flashTimer);
      flashTimer = setTimeout(() => {
        flashTimer = null;
        flashReason = null;
        publish();
      }, FLASH_MS);
      publish();
      onViolationRef.current(reason);
    };

    const handleKey = (e: KeyboardEvent) => {
      const found = guardedShortcut(e);
      if (!found) return;
      if (found === "print_attempt") e.preventDefault();
      if (found === "screenshot_key") {
        // The image is already on the clipboard when the key comes up; replacing it is the most a page can do.
        try { void navigator.clipboard?.writeText("").catch(() => {}); } catch { /* best effort */ }
      }
      hardViolation(found);
    };

    const handleBeforePrint = () => hardViolation("print_attempt");

    const preventAction = (e: Event) => {
      e.preventDefault();
      const now = Date.now();
      if (now - lastNoticeRef.current > 5000) {
        lastNoticeRef.current = now;
        onBlockedRef.current();
      }
    };

    let poll: ReturnType<typeof setInterval> | null = null;
    const viewport = window.visualViewport;

    document.addEventListener("visibilitychange", check);
    window.addEventListener("blur", check);
    window.addEventListener("focus", check);
    window.addEventListener("resize", check);
    window.addEventListener("orientationchange", check);
    viewport?.addEventListener("resize", check);
    window.addEventListener("keydown", handleKey, true);
    window.addEventListener("keyup", handleKey, true);
    window.addEventListener("beforeprint", handleBeforePrint);
    document.addEventListener("copy", preventAction);
    document.addEventListener("paste", preventAction);
    document.addEventListener("contextmenu", preventAction);
    poll = setInterval(check, POLL_MS);
    // The window may already be split when the exam is opened.
    check();

    return () => {
      document.removeEventListener("visibilitychange", check);
      window.removeEventListener("blur", check);
      window.removeEventListener("focus", check);
      window.removeEventListener("resize", check);
      window.removeEventListener("orientationchange", check);
      viewport?.removeEventListener("resize", check);
      window.removeEventListener("keydown", handleKey, true);
      window.removeEventListener("keyup", handleKey, true);
      window.removeEventListener("beforeprint", handleBeforePrint);
      document.removeEventListener("copy", preventAction);
      document.removeEventListener("paste", preventAction);
      document.removeEventListener("contextmenu", preventAction);
      if (poll) clearInterval(poll);
      if (episodeTimer) clearTimeout(episodeTimer);
      if (flashTimer) clearTimeout(flashTimer);
      recheckRef.current = () => {};
      setCover(prev => (prev.covered ? { covered: false, reason: null } : prev));
    };
  }, [watching, graceMs]);

  const recheck = useCallback(() => recheckRef.current(), []);
  return { covered: cover.covered, reason: cover.reason, recheck };
}
