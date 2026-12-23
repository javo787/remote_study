import type { Metadata } from "next";
import { StudentOverview } from "@/features/cards/StudentOverview";
import { getDictionary } from "@/lib/i18n";
import { requireRole } from "@/server/auth";
import { resolveLocale } from "@/server/locale";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  return { title: getDictionary(await resolveLocale(params)).cards.title };
}

export default async function StudentCardsPage({ params }: { params: Promise<{ locale: string }> }) {
  const locale = await resolveLocale(params);
  await requireRole(["student"], locale);
  return <StudentOverview locale={locale} />;
}
