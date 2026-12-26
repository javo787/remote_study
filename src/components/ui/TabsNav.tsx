"use client";

import { useEffect, useRef } from "react";
import Link from "@/components/ui/Link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/cn";

export interface TabItem {
  href: string;
  label: string;
  /** Extra path prefixes that keep the tab active */
  match?: string[];
  /** Active only on this exact path (use when a sibling tab lives below it) */
  exact?: boolean;
}

/** Route-based tabs. The active tab is derived from the URL so deep links and back/forward just work. */
export function TabsNav({ items, className, ariaLabel }: { items: TabItem[]; className?: string; ariaLabel?: string }) {
  const pathname = usePathname();
  const strip = useRef<HTMLElement>(null);

  // On a phone a long strip scrolls sideways: bring the open tab into view instead of leaving it cut off at the edge.
  useEffect(() => {
    const nav = strip.current;
    const open = nav?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!nav || !open) return;
    const left = open.getBoundingClientRect().left - nav.getBoundingClientRect().left + nav.scrollLeft;
    nav.scrollLeft = left - (nav.clientWidth - open.offsetWidth) / 2;
  }, [pathname]);

  return (
    <nav ref={strip} aria-label={ariaLabel} className={cn("inline-flex max-w-full gap-1 overflow-x-auto rounded-2xl bg-raised p-1 no-scrollbar", className)}>
      {items.map((item) => {
        const active = pathname === item.href || (!item.exact && pathname.startsWith(`${item.href}/`)) || item.match?.some((m) => pathname.startsWith(m));
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "whitespace-nowrap rounded-xl px-4 py-2 text-sm font-semibold transition-colors",
              active ? "bg-surface text-brand-ink shadow-sm ring-1 ring-line" : "text-muted hover:text-ink",
            )}
          >
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}
