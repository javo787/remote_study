import type { Metadata } from "next";
import { DeckPreviewPage } from "@/features/cards/pages/DeckPages";
import { getDictionary } from "@/lib/i18n";
import { resolveLocale } from "@/server/locale";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  return { title: getDictionary(await resolveLocale(params)).cards.manage.tabs.preview };
}

export default async function TeacherDeckPreviewPage({ params }: { params: Promise<{ locale: string; deckId: string }> }) {
  const { deckId } = await params;
  return <DeckPreviewPage locale={await resolveLocale(params)} area="teacher" deckId={deckId} />;
}
