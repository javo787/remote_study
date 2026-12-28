"use client";

import { usePathname } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";

interface ShellState {
  collapsed: boolean;
  mobileOpen: boolean;
  toggleCollapsed: () => void;
  setMobileOpen: (open: boolean) => void;
}

const ShellContext = createContext<ShellState | null>(null);

export function useShell() {
  const ctx = useContext(ShellContext);
  if (!ctx) throw new Error("useShell must be used inside <ShellFrame>");
  return ctx;
}

const STORAGE_KEY = "learnio.sidebar.collapsed";

/** The element the address fragment (`#card-list`) points at, if this page has it. */
function fragmentTarget(): HTMLElement | null {
  const id = window.location.hash.slice(1);
  if (!id) return null;
  try {
    return document.getElementById(decodeURIComponent(id));
  } catch {
    return null; // a malformed %-escape in the address
  }
}

/**
 * The fixed, rounded application frame. State lives in data-attributes so the sidebar and
 * labels collapse with pure CSS and server-rendered children never need to re-render.
 */
export function ShellFrame({ sidebar, children }: { sidebar: ReactNode; children: ReactNode }) {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const pathname = usePathname();

  useEffect(() => {
    try {
      setCollapsed(localStorage.getItem(STORAGE_KEY) === "1");
    } catch {
      /* storage unavailable — keep default */
    }
  }, []);

  // Close the drawer and reset scroll whenever the route changes, unless the address points at a place on the page
  // (a link like /cards?q=word#card-list): then that is where the page opens.
  useEffect(() => {
    setMobileOpen(false);
    const target = fragmentTarget();
    if (target) target.scrollIntoView();
    else document.getElementById("main-content")?.scrollTo({ top: 0 });
  }, [pathname]);

  const toggleCollapsed = useCallback(() => {
    setCollapsed((c) => {
      try {
        localStorage.setItem(STORAGE_KEY, c ? "0" : "1");
      } catch {
        /* ignore */
      }
      return !c;
    });
  }, []);

  const value = useMemo(() => ({ collapsed, mobileOpen, toggleCollapsed, setMobileOpen }), [collapsed, mobileOpen, toggleCollapsed]);

  return (
    <ShellContext.Provider value={value}>
      <div className="shell-frame group/shell" data-collapsed={collapsed} data-mobile-open={mobileOpen}>
        {sidebar}
        {mobileOpen && (
          <button
            type="button"
            aria-label="Close menu"
            onClick={() => setMobileOpen(false)}
            className="fixed inset-0 z-30 bg-black/50 backdrop-blur-[2px] lg:hidden"
          />
        )}
        <div className="flex min-w-0 flex-1 flex-col">{children}</div>
      </div>
    </ShellContext.Provider>
  );
}
