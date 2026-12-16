import type { Metadata } from "next";
import { RimCard } from "@/components/ui/RimCard";
import { COUNTRIES } from "@/features/users/countries";
import { PushSection } from "@/features/notifications/PushSection";
import { InstallCard } from "@/features/pwa/InstallCard";
import { ProfileForm } from "@/features/users/ProfileForm";
import { localAuthEnabled } from "@/server/firebase-config";
import { getDictionary } from "@/lib/i18n";
import { getProfile } from "@/server/dal/users.dal";
import { resolveLocale } from "@/server/locale";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const locale = await resolveLocale(params);
  return { title: getDictionary(locale).settings.title };
}

export default async function StudentSettingsPage() {
  const profile = await getProfile();
  return (
    <div className="grid gap-6">
      <RimCard pad="lg" className="max-w-3xl">
        <ProfileForm emailLocked={!localAuthEnabled()} profile={profile} countries={[...COUNTRIES]} showTeacherFields={false} />
      </RimCard>
      <PushSection />
      <InstallCard />
    </div>
  );
}
