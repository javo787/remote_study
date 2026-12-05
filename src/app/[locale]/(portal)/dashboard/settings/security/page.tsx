import type { Metadata } from "next";
import { RimCard } from "@/components/ui/RimCard";
import { SecuritySection } from "@/features/users/SecuritySection";
import { getDictionary } from "@/lib/i18n";
import { resolveLocale } from "@/server/locale";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const locale = await resolveLocale(params);
  return { title: getDictionary(locale).settings.tabs.security };
}

export default function StudentSecurityPage() {
  return (
    <RimCard pad="lg" className="max-w-3xl">
      <SecuritySection />
    </RimCard>
  );
}
