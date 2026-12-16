import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/PageHeader";
import { RimCard } from "@/components/ui/RimCard";
import { PushSection } from "@/features/notifications/PushSection";
import { DirectoryToggle } from "@/features/team/DirectoryToggle";
import { COUNTRIES } from "@/features/users/countries";
import { ProfileForm } from "@/features/users/ProfileForm";
import { SecuritySection } from "@/features/users/SecuritySection";
import { getDictionary } from "@/lib/i18n";
import { getDirectoryVisibility } from "@/server/dal/team.dal";
import { getProfile } from "@/server/dal/users.dal";
import { localAuthEnabled } from "@/server/firebase-config";
import { resolveLocale } from "@/server/locale";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const locale = await resolveLocale(params);
  return { title: getDictionary(locale).senior.settings.title };
}

export default async function SeniorSettingsPage({ params }: { params: Promise<{ locale: string }> }) {
  const locale = await resolveLocale(params);
  const t = getDictionary(locale);
  const [profile, listed] = await Promise.all([getProfile(), getDirectoryVisibility()]);
  return (
    <>
      <PageHeader title={t.senior.settings.title} subtitle={t.senior.settings.subtitle} />
      <div className="grid max-w-5xl gap-6">
        <DirectoryToggle listed={listed} />
        <RimCard pad="lg">
          <ProfileForm emailLocked={!localAuthEnabled()} profile={profile} countries={[...COUNTRIES]} showTeacherFields />
        </RimCard>
        <RimCard pad="lg">
          <SecuritySection />
        </RimCard>
        <PushSection />
      </div>
    </>
  );
}
