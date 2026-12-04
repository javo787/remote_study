import type { ReactNode } from "react";
import { NAV_BY_ROLE } from "@/config/navigation";
import { getDictionary, fmt } from "@/lib/i18n";
import type { SessionUser } from "@/server/auth";
import { getStudentOverview } from "@/server/dal/analytics.dal";
import { listConversations } from "@/server/dal/messages.dal";
import type { Locale } from "@/types";
import { LearningTrendWidget } from "./LearningTrendWidget";
import { ShellFrame } from "./ShellFrame";
import { SidebarNav } from "./SidebarNav";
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
  const [overview, conversations] = await Promise.all([
    user.role === "student" ? getStudentOverview() : Promise.resolve(null),
    user.role === "admin" ? Promise.resolve([]) : listConversations(),
  ]);
  const unread = conversations.reduce((n, c) => n + c.unread, 0);
  const weekTotal = overview ? overview.trend.reduce((a, b) => a + b, 0) : 0;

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
            groups={NAV_BY_ROLE[user.role]}
            logoutAction={logoutAction}
            widget={
              overview ? (
                <LearningTrendWidget title={t.topbar.learningTrend} values={overview.trend} caption={fmt(t.student.overview.activity.lessons, { n: weekTotal })} />
              ) : undefined
            }
          />
        }
      >
        <Topbar user={{ name: user.name, email: user.email, hue: user.hue, role: user.role }} unread={unread} logoutAction={logoutAction} />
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
