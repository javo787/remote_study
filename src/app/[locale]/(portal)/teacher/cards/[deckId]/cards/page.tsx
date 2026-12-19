import type { Metadata } from "next";
import { DeckCardsPage } from "@/features/cards/pages/DeckPages";
import { getDictionary } from "@/lib/i18n";
import { resolveLocale } from "@/server/locale";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  return { title: getDictionary(await resolveLocale(params)).cards.manage.tabs.cards };
}

export default async function TeacherDeckCardsPage({ params }: { params: Promise<{ locale: string; deckId: string }> }) {
  const { deckId } = await params;
  return <DeckCardsPage locale={await resolveLocale(params)} area="teacher" deckId={deckId} />;
}
