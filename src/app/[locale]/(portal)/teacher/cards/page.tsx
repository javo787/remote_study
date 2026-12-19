import type { Metadata } from "next";
import { DeckListPage } from "@/features/cards/pages/DeckListPage";
import { getDictionary } from "@/lib/i18n";
import { resolveLocale } from "@/server/locale";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  return { title: getDictionary(await resolveLocale(params)).cards.title };
}

export default async function TeacherCardsPage({ params }: { params: Promise<{ locale: string }> }) {
  return <DeckListPage locale={await resolveLocale(params)} area="teacher" />;
}
