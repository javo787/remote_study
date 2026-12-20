import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/PageHeader";
import { RimCard } from "@/components/ui/RimCard";
import { COUNTRIES } from "@/features/users/countries";
import { ProfileCompleteness } from "@/features/users/ProfileCompleteness";
import { ProfileForm } from "@/features/users/ProfileForm";
import { localAuthEnabled } from "@/server/firebase-config";
import { PushSection } from "@/features/notifications/PushSection";
import { InstallCard } from "@/features/pwa/InstallCard";
import { SecuritySection } from "@/features/users/SecuritySection";
import { getDictionary } from "@/lib/i18n";
import { getProfile } from "@/server/dal/users.dal";
import { resolveLocale } from "@/server/locale";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const locale = await resolveLocale(params);
  return { title: getDictionary(locale).teacher.settings.title };
}

export default async function TeacherSettingsPage({ params }: { params: Promise<{ locale: string }> }) {
  const locale = await resolveLocale(params);
  const t = getDictionary(locale);
  const profile = await getProfile();
  return (
    <>
      <PageHeader title={t.teacher.settings.title} subtitle={t.teacher.settings.subtitle} />
      <div className="grid max-w-5xl gap-6">
        {profile.role === "teacher" && <ProfileCompleteness profile={profile} locale={locale} />}
        <RimCard pad="lg">
          <ProfileForm emailLocked={!localAuthEnabled()} profile={profile} countries={[...COUNTRIES]} showTeacherFields />
        </RimCard>
        <RimCard pad="lg">
          <SecuritySection />
        </RimCard>
        <PushSection />
        <InstallCard />
      </div>
    </>
  );
}
