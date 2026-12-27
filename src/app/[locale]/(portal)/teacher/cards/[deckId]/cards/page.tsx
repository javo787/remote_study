import type { Metadata } from "next";
import { DeckCardsPage } from "@/features/cards/pages/DeckPages";
import { getDictionary } from "@/lib/i18n";
import { resolveLocale } from "@/server/locale";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  return { title: getDictionary(await resolveLocale(params)).cards.manage.tabs.cards };
}

export default async function TeacherDeckCardsPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string; deckId: string }>;
  /** `q` opens the list already narrowed to a card, as the link under "the hardest cards" does. */
  searchParams: Promise<{ q?: string | string[] }>;
}) {
  const [{ deckId }, { q }] = await Promise.all([params, searchParams]);
  return <DeckCardsPage locale={await resolveLocale(params)} area="teacher" deckId={deckId} query={typeof q === "string" ? q : undefined} />;
}
