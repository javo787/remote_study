import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/PageHeader";
import { RimCard } from "@/components/ui/RimCard";
import { PushSection } from "@/features/notifications/PushSection";
import { InstallCard } from "@/features/pwa/InstallCard";
import { COUNTRIES } from "@/features/users/countries";
import { ProfileForm } from "@/features/users/ProfileForm";
import { SecuritySection } from "@/features/users/SecuritySection";
import { getDictionary } from "@/lib/i18n";
import { getProfile } from "@/server/dal/users.dal";
import { localAuthEnabled } from "@/server/firebase-config";
import { resolveLocale } from "@/server/locale";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const locale = await resolveLocale(params);
  return { title: getDictionary(locale).mentor.settings.title };
}

export default async function MentorSettingsPage({ params }: { params: Promise<{ locale: string }> }) {
  const locale = await resolveLocale(params);
  const t = getDictionary(locale);
  const profile = await getProfile();
  return (
    <>
      <PageHeader title={t.mentor.settings.title} subtitle={t.mentor.settings.subtitle} />
      <div className="grid max-w-5xl gap-6">
        <RimCard pad="lg">
          <ProfileForm emailLocked={!localAuthEnabled()} profile={profile} countries={[...COUNTRIES]} showTeacherFields={false} />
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
