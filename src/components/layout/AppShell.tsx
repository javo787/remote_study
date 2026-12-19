import { Suspense, type ReactNode } from "react";
import { navFor } from "@/config/navigation";
import { getDictionary, fmt } from "@/lib/i18n";
import type { SessionUser } from "@/server/auth";
import { countMyUnreadNotifications } from "@/server/dal/notifications.dal";
import { arePaymentsEnabled } from "@/server/dal/settings.dal";
import { getFirebaseWebConfig } from "@/server/firebase-config";
import type { Locale } from "@/types";
import { ShellFrame } from "./ShellFrame";
import { SidebarNav } from "./SidebarNav";
import { TrendWidget, TrendWidgetFallback } from "@/features/student/TrendWidget";
import { ActivityTracker } from "@/features/usage/ActivityTracker";
import { Topbar } from "./Topbar";

/** Single private shell for all three roles: sidebar + topbar are driven by NAV_BY_ROLE[role]. */
export async function AppShell({
  user,
  locale,
  logoutAction,
  children,
}: {
  user: SessionUser;
  locale: Locale;
  logoutAction: () => Promise<void>;
  children: ReactNode;
}) {
  const t = getDictionary(locale);
  // Only what the frame itself needs. The sidebar chart streams in on its own: the page used to wait for a full overview
  // (all courses, categories, teachers) on every load, only to draw seven numbers.
  const [unread, firebase, payments] = await Promise.all([user.role === "admin" ? Promise.resolve(0) : countMyUnreadNotifications(), getFirebaseWebConfig(), arePaymentsEnabled()]);

  return (
    <>
      <a
        href="#main-content"
        className="sr-only z-[60] rounded-xl bg-surface px-4 py-2 text-sm font-semibold text-ink shadow-soft focus:not-sr-only focus:fixed focus:start-4 focus:top-4"
      >
        {t.common.skipToContent}
      </a>
      <ShellFrame
        sidebar={
          <SidebarNav
            groups={navFor(user.role, payments)}
            logoutAction={logoutAction}
            widget={
              user.role === "student" ? (
                <Suspense fallback={<TrendWidgetFallback />}>
                  <TrendWidget locale={locale} />
                </Suspense>
              ) : undefined
            }
          />
        }
      >
        <Topbar user={{ id: user.id, name: user.name, email: user.email, hue: user.hue, avatar: user.avatar, role: user.role }} unread={unread} firebase={firebase} logoutAction={logoutAction} />
        <ActivityTracker />
        <main id="main-content" tabIndex={-1} className="scroll-thin min-h-0 flex-1 overflow-y-auto outline-none">
          <div className="mx-auto w-full max-w-[var(--content-max)] px-4 pb-10 pt-6 sm:px-6 lg:px-8 lg:pt-8">{children}</div>
          <footer className="border-t border-line/70 px-6 py-4 text-center text-xs text-muted">
            {fmt(t.common.footerRights, { year: new Date().getFullYear() })} · v0.1.0
          </footer>
        </main>
      </ShellFrame>
    </>
  );
}
