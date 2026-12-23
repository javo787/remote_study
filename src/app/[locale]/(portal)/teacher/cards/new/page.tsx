import type { Metadata } from "next";
import { NewDeckPage } from "@/features/cards/pages/DeckPages";
import { getDictionary } from "@/lib/i18n";
import { resolveLocale } from "@/server/locale";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  return { title: getDictionary(await resolveLocale(params)).cards.manage.newDeck };
}

export default async function TeacherNewDeckPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ course?: string | string[] }> }) {
  const { course } = await searchParams;
  return <NewDeckPage locale={await resolveLocale(params)} area="teacher" course={typeof course === "string" ? course : undefined} />;
}
