import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/PageHeader";
import { RimCard } from "@/components/ui/RimCard";
import { COUNTRIES } from "@/features/users/countries";
import { PlatformSettingsForm } from "@/features/users/PlatformSettingsForm";
import { ProfileForm } from "@/features/users/ProfileForm";
import { localAuthEnabled } from "@/server/firebase-config";
import { SecuritySection } from "@/features/users/SecuritySection";
import { getDictionary } from "@/lib/i18n";
import { getPlatformSettings } from "@/server/dal/settings.dal";
import { getProfile } from "@/server/dal/users.dal";
import { resolveLocale } from "@/server/locale";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const locale = await resolveLocale(params);
  return { title: getDictionary(locale).admin.settings.title };
}

export default async function AdminSettingsPage({ params }: { params: Promise<{ locale: string }> }) {
  const locale = await resolveLocale(params);
  const t = getDictionary(locale);
  const [profile, settings] = await Promise.all([getProfile(), getPlatformSettings()]);
  return (
    <>
      <PageHeader title={t.admin.settings.title} subtitle={t.admin.settings.subtitle} />
      <div className="grid max-w-5xl gap-6">
        <RimCard pad="lg">
          <PlatformSettingsForm settings={settings} />
        </RimCard>
        <RimCard pad="lg">
          <ProfileForm emailLocked={!localAuthEnabled()} profile={profile} countries={[...COUNTRIES]} showTeacherFields />
        </RimCard>
        <RimCard pad="lg">
          <SecuritySection />
        </RimCard>
      </div>
    </>
  );
}
