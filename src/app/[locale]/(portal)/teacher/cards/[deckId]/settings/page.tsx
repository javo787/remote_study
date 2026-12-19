import type { Metadata } from "next";
import { DeckSettingsPage } from "@/features/cards/pages/DeckPages";
import { getDictionary } from "@/lib/i18n";
import { resolveLocale } from "@/server/locale";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  return { title: getDictionary(await resolveLocale(params)).cards.manage.tabs.settings };
}

export default async function TeacherDeckSettingsPage({ params }: { params: Promise<{ locale: string; deckId: string }> }) {
  const { deckId } = await params;
  return <DeckSettingsPage locale={await resolveLocale(params)} area="teacher" deckId={deckId} />;
}
