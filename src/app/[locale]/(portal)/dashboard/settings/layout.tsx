import type { ReactNode } from "react";
import { PageHeader } from "@/components/ui/PageHeader";
import { TabsNav } from "@/components/ui/TabsNav";
import { getDictionary, withLocale } from "@/lib/i18n";
import { resolveLocale } from "@/server/locale";

export default async function StudentSettingsLayout({ children, params }: { children: ReactNode; params: Promise<{ locale: string }> }) {
  const locale = await resolveLocale(params);
  const t = getDictionary(locale);
  return (
    <>
      <PageHeader title={t.settings.title} subtitle={t.settings.subtitle} />
      <TabsNav
        className="mb-6"
        ariaLabel={t.settings.title}
        items={[
          { href: withLocale(locale, "/dashboard/settings"), label: t.settings.tabs.profile, exact: true },
          { href: withLocale(locale, "/dashboard/settings/security"), label: t.settings.tabs.security },
        ]}
      />
      {children}
    </>
  );
}
