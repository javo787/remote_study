"use client";

import Link from "@/components/ui/Link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/cn";

export function PublicNav({ items, className, onNavigate }: { items: Array<{ href: string; label: string; exact?: boolean }>; className?: string; onNavigate?: () => void }) {
  const pathname = usePathname();
  return (
    <nav aria-label="Primary" className={cn("flex items-center gap-1", className)}>
      {items.map((item) => {
        const active = item.exact ? pathname === item.href : pathname === item.href || pathname.startsWith(`${item.href}/`);
        return (
          <Link
            key={item.href}
            href={item.href}
            onClick={onNavigate}
            aria-current={active ? "page" : undefined}
            className={cn(
              "rounded-full px-4 py-2 text-sm font-semibold transition-colors",
              active ? "bg-brand-soft text-brand-ink" : "text-ink-2 hover:bg-brand-soft/70 hover:text-brand-ink",
            )}
          >
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}
