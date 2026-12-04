"use client";

import { Bell, Bookmark, LogOut, PanelLeft, Settings, Store } from "lucide-react";
import Link from "@/components/ui/Link";
import { Avatar } from "@/components/ui/Avatar";
import { Badge } from "@/components/ui/Badge";
import { Dropdown, DropdownLabel, DropdownSeparator, dropdownItemClass } from "@/components/ui/Dropdown";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import { cn } from "@/lib/cn";
import { HOME_BY_ROLE } from "@/lib/rbac";
import { withLocale } from "@/lib/i18n";
import type { Role } from "@/types";
import { LanguageSwitcher } from "./LanguageSwitcher";
import { useI18n } from "./Providers";
import { useShell } from "./ShellFrame";

const CIRCLE = "relative inline-flex size-10 items-center justify-center rounded-full bg-control text-ink-2 ring-1 ring-line transition hover:text-brand [&>svg]:size-[18px]";

export function Topbar({
  user,
  unread,
  logoutAction,
}: {
  user: { name: string; email: string; hue: number; role: Role };
  unread: number;
  logoutAction: () => Promise<void>;
}) {
  const { t, locale } = useI18n();
  const { toggleCollapsed, setMobileOpen } = useShell();
  const home = HOME_BY_ROLE[user.role];
  const messagesHref = withLocale(locale, user.role === "teacher" ? "/teacher/messages" : "/dashboard/messages");

  return (
    <header className="flex h-[var(--shell-header)] shrink-0 items-center gap-2 border-b border-line/70 px-4 sm:gap-3 sm:px-6">
      <button type="button" onClick={() => setMobileOpen(true)} aria-label={t.topbar.openMenu} className={cn(CIRCLE, "lg:hidden")}>
        <PanelLeft className="flip-rtl" />
      </button>
      <button type="button" onClick={toggleCollapsed} aria-label={t.topbar.toggleSidebar} className={cn(CIRCLE, "hidden lg:inline-flex")}>
        <PanelLeft className="flip-rtl" />
      </button>

      <div className="ms-auto flex items-center gap-2 sm:gap-3">
        <LanguageSwitcher className="hidden sm:inline-flex" />
        <ThemeToggle label={t.common.theme.toggle} />
        <Link href={withLocale(locale, "/")} className={cn(CIRCLE, "hidden sm:inline-flex")} aria-label={t.topbar.visitSite} title={t.topbar.visitSite}>
          <Store />
        </Link>
        {user.role === "student" && (
          <Link href={withLocale(locale, "/dashboard/saved")} className={cn(CIRCLE, "hidden sm:inline-flex")} aria-label={t.topbar.saved} title={t.topbar.saved}>
            <Bookmark />
          </Link>
        )}
        {user.role !== "admin" && (
          <Link href={messagesHref} className={CIRCLE} aria-label={t.topbar.notifications} title={t.topbar.notifications}>
            <Bell />
            {unread > 0 && (
              <span className="absolute -end-0.5 -top-0.5 flex min-w-4 items-center justify-center rounded-full bg-brand px-1 text-[10px] font-bold leading-4 text-[var(--on-primary)]">
                {unread}
              </span>
            )}
          </Link>
        )}

        <Dropdown
          label={user.name}
          triggerClassName="flex items-center gap-2.5 rounded-full bg-control p-1 pe-3 ring-1 ring-line transition hover:ring-brand/40"
          trigger={
            <>
              <Avatar name={user.name} hue={user.hue} size="sm" />
              <span className="hidden max-w-32 truncate text-sm font-semibold text-ink md:inline">{user.name}</span>
              {user.role !== "student" && <Badge tone="brand" className="hidden md:inline-flex">{t.common.roles[user.role]}</Badge>}
            </>
          }
        >
          <DropdownLabel>{user.email}</DropdownLabel>
          <Link role="menuitem" href={withLocale(locale, `${home}/settings`)} className={dropdownItemClass}>
            <Settings aria-hidden="true" />
            {t.topbar.settings}
          </Link>
          <Link role="menuitem" href={withLocale(locale, "/")} className={dropdownItemClass}>
            <Store aria-hidden="true" />
            {t.topbar.visitSite}
          </Link>
          <DropdownSeparator />
          <form action={logoutAction}>
            <button type="submit" role="menuitem" className={cn(dropdownItemClass, "hover:!text-[var(--bad)]")}>
              <LogOut aria-hidden="true" />
              {t.common.logout}
            </button>
          </form>
        </Dropdown>
      </div>
    </header>
  );
}
