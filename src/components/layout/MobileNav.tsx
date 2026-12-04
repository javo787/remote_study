"use client";

import { Menu, X } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";

export function MobileNav({ children, openLabel, closeLabel }: { children: ReactNode; openLabel: string; closeLabel: string }) {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  useEffect(() => setOpen(false), [pathname]);

  return (
    <div className="md:hidden">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-label={open ? closeLabel : openLabel}
        className="inline-flex size-10 items-center justify-center rounded-full bg-surface text-ink ring-1 ring-line"
      >
        {open ? <X className="size-5" /> : <Menu className="size-5" />}
      </button>
      {open && (
        <div className="absolute inset-x-0 top-full z-40 animate-rise-in border-b border-line bg-background px-4 pb-5 pt-2 shadow-soft">
          <div className="mx-auto flex max-w-7xl flex-col gap-4">{children}</div>
        </div>
      )}
    </div>
  );
}
