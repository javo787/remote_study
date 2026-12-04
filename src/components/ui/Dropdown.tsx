"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { cn } from "@/lib/cn";

/**
 * Minimal accessible menu button. Items are passed as children (links or <form><button>), so
 * server-rendered markup and Server Actions work inside it.
 */
export function Dropdown({
  trigger,
  label,
  children,
  align = "end",
  className,
  triggerClassName,
}: {
  trigger: ReactNode;
  label: string;
  children: ReactNode;
  align?: "start" | "end";
  className?: string;
  triggerClassName?: string;
}) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const id = useId();

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={root} className={cn("relative inline-block", className)}>
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={id}
        aria-label={label}
        onClick={() => setOpen((o) => !o)}
        className={triggerClassName}
      >
        {trigger}
      </button>
      {open && (
        <div
          id={id}
          role="menu"
          onClick={() => setOpen(false)}
          className={cn(
            "absolute top-full z-50 mt-2 min-w-48 animate-rise-in rounded-2xl bg-surface p-1.5 shadow-soft ring-1 ring-line",
            align === "end" ? "end-0" : "start-0",
          )}
        >
          {children}
        </div>
      )}
    </div>
  );
}

const ITEM = "flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-start text-sm font-medium text-ink-2 transition-colors hover:bg-raised hover:text-ink [&>svg]:size-4 [&>svg]:text-muted";

export const dropdownItemClass = ITEM;

export function DropdownLabel({ children }: { children: ReactNode }) {
  return <div className="px-3 py-2 text-xs font-semibold uppercase tracking-wide text-muted">{children}</div>;
}

export function DropdownSeparator() {
  return <div role="separator" className="my-1.5 h-px bg-line" />;
}
