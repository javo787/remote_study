"use client";

import { LogOut } from "lucide-react";
import Link from "@/components/ui/Link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { IconChip } from "@/components/ui/IconChip";
import type { NavGroup } from "@/config/navigation";
import { leaveDevice } from "@/features/cards/offline/leave";
import { cn } from "@/lib/cn";
import { withLocale } from "@/lib/i18n";
import { navigationTarget } from "@/lib/nav-track";
import { LogoMark } from "./Logo";
import { NAV_ICONS } from "./nav-icons";
import { useI18n } from "./Providers";
import { useShell } from "./ShellFrame";

/** Labels disappear when the frame is collapsed (desktop only — the drawer always shows them). */
const LABEL = "group-data-[collapsed=true]/shell:lg:hidden";

export function SidebarNav({
  groups,
  widget,
  logoutAction,
}: {
  groups: NavGroup[];
  widget?: ReactNode;
  logoutAction: () => Promise<void>;
}) {
  const { t, locale } = useI18n();
  const pathname = usePathname();
  const { setMobileOpen } = useShell();
  // The tapped item lights up at once; waiting for the new page to arrive made a slow connection feel like a dead tap.
  const [pendingHref, setPendingHref] = useState<string | null>(null);
  useEffect(() => setPendingHref(null), [pathname]);
  useEffect(() => {
    if (!pendingHref) return;
    const id = setTimeout(() => setPendingHref(null), 20_000); // the move never landed: show where we really are
    return () => clearTimeout(id);
  }, [pendingHref]);

  const isActive = (item: NavGroup["items"][number]) => {
    const full = withLocale(locale, item.href);
    if (item.exact) return pathname === full;
    return pathname === full || pathname.startsWith(`${full}/`) || !!item.match?.some((m) => pathname.startsWith(withLocale(locale, m)));
  };

  return (
    <aside className="dashboard-sidebar dark flex shrink-0 flex-col text-white" aria-label="Main">
      <div className="flex h-[var(--shell-header)] shrink-0 items-center gap-2.5 px-5 group-data-[collapsed=true]/shell:lg:justify-center group-data-[collapsed=true]/shell:lg:px-0">
        <Link href={withLocale(locale, "/")} aria-label="Anvil Academy" className="flex items-center gap-2.5">
          <LogoMark />
          <span className={cn("whitespace-nowrap text-lg font-bold tracking-tight", LABEL)}>
            Anvil <span className="text-brand">Academy</span>
          </span>
        </Link>
      </div>

      <nav className="scroll-thin flex-1 space-y-5 overflow-y-auto px-3 pb-3 pt-2">
        {groups.map((group) => (
          <div key={group.id}>
            <p className={cn("px-3 pb-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-white/45", LABEL)}>
              {t.nav.groups[group.label as keyof typeof t.nav.groups]}
            </p>
            <ul className="space-y-1">
              {group.items.map((item) => {
                const Icon = NAV_ICONS[item.icon];
                const href = withLocale(locale, item.href);
                const active = pendingHref ? href === pendingHref : isActive(item);
                const label = t.nav.items[item.label as keyof typeof t.nav.items];
                return (
                  <li key={item.id}>
                    <Link
                      href={href}
                      aria-current={active ? "page" : undefined}
                      title={label}
                      onClick={(e) => {
                        setMobileOpen(false);
                        if (navigationTarget(e.nativeEvent, e.currentTarget, { origin: location.origin, pathname })) setPendingHref(href);
                      }}
                      className={cn(
                        "group/item flex items-center gap-3 rounded-2xl p-1.5 pe-3 text-sm font-medium transition-[color,background-color,transform] active:scale-[0.97]",
                        "group-data-[collapsed=true]/shell:lg:justify-center group-data-[collapsed=true]/shell:lg:pe-1.5",
                        active ? "bg-gradient-to-r from-brand/25 to-brand/5 text-brand ring-1 ring-brand/30" : "text-white/75 hover:bg-white/8 hover:text-white",
                      )}
                    >
                      <IconChip size="sm" tone={active ? "accent" : "neutral"} className={cn(!active && "bg-white/8 text-white/80 ring-white/10 group-hover/item:text-brand")}>
                        <Icon strokeWidth={2} />
                      </IconChip>
                      <span className={cn("truncate", LABEL)}>{label}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      <div className="space-y-3 p-3">
        <div className={LABEL}>{widget}</div>
        <form action={logoutAction} onSubmit={() => void leaveDevice()}>
          <button
            type="submit"
            title={t.common.logout}
            className="group/item flex w-full items-center gap-3 rounded-2xl p-1.5 pe-3 text-sm font-medium text-white/75 transition-colors hover:bg-white/8 hover:text-white group-data-[collapsed=true]/shell:lg:justify-center group-data-[collapsed=true]/shell:lg:pe-1.5"
          >
            <IconChip size="sm" className="bg-white/8 text-white/80 ring-white/10 group-hover/item:text-[var(--bad)]">
              <LogOut strokeWidth={2} className="rtl:-scale-x-100" />
            </IconChip>
            <span className={LABEL}>{t.common.logout}</span>
          </button>
        </form>
      </div>
    </aside>
  );
}
