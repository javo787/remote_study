import type { Metadata } from "next";
import type { ReactNode } from "react";
import { AppShell } from "@/components/layout/AppShell";
import { RoleHint } from "@/components/layout/RoleHint";
import { logoutAction } from "@/features/auth/actions";
import { InstallPrompt } from "@/features/pwa/InstallPrompt";
import { verifySession } from "@/server/auth";
import { resolveLocale } from "@/server/locale";

/** Private shell: every route below needs a valid session. Role checks live in the area layouts. */
/** Session-dependent: never prerender (a prerendered redirect would be served to everyone). */
export const dynamic = "force-dynamic";

export const metadata: Metadata = { robots: { index: false, follow: false } };

export default async function PortalLayout({ children, params }: { children: ReactNode; params: Promise<{ locale: string }> }) {
  const locale = await resolveLocale(params);
  const user = await verifySession(locale);
  return (
    <div className="lms-portal">
      <RoleHint role={user.role} uid={user.id} />
      <AppShell user={user} locale={locale} logoutAction={logoutAction.bind(null, locale)}>
        {children}
      </AppShell>
      <InstallPrompt />
    </div>
  );
}
