import type { Metadata } from "next";
import { StudyRunner } from "@/features/cards/StudyRunner";
import { getDictionary, LOCALES } from "@/lib/i18n";
import { resolveLocale } from "@/server/locale";

/**
 * The study screen, the same for everybody and built at deploy time. That is what lets the service worker keep it on the
 * phone and open it without a connection: nothing in it depends on who is looking. The cards are asked of `/api/cards`
 * (or taken from the device) by the browser, and who is signed in is the API's business.
 */
export const dynamic = "force-static";
export const dynamicParams = false;

export function generateStaticParams() {
  return LOCALES.map((locale) => ({ locale }));
}

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const locale = await resolveLocale(params);
  return { title: getDictionary(locale).cards.title, robots: { index: false, follow: false } };
}

export default async function StudyPage({ params }: { params: Promise<{ locale: string }> }) {
  const locale = await resolveLocale(params);
  return <StudyRunner locale={locale} />;
}
