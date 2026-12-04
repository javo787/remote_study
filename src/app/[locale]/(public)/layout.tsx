import type { ReactNode } from "react";
import { PublicFooter } from "@/components/layout/PublicFooter";
import { PublicHeader } from "@/components/layout/PublicHeader";
import { resolveLocale } from "@/server/locale";

/** Session-dependent: never prerender (a prerendered redirect would be served to everyone). */
export const dynamic = "force-dynamic";

export default async function PublicLayout({ children, params }: { children: ReactNode; params: Promise<{ locale: string }> }) {
  const locale = await resolveLocale(params);
  return (
    <div className="lms-public flex min-h-dvh flex-col bg-background text-foreground">
      <PublicHeader locale={locale} />
      <main id="main-content" className="flex-1">
        {children}
      </main>
      <PublicFooter locale={locale} />
    </div>
  );
}
