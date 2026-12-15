import type { Metadata } from "next";
import { JsonLd } from "@/components/seo/JsonLd";
import { BrandMarquee } from "@/features/landing/BrandMarquee";
import { CareerSection } from "@/features/landing/CareerSection";
import { CtaSection } from "@/features/landing/CtaSection";
import { Hero } from "@/features/landing/Hero";
import { InstructorsSection } from "@/features/landing/InstructorsSection";
import { LivePromoBand } from "@/features/landing/LivePromoBand";
import { Testimonials } from "@/features/landing/Testimonials";
import { WhyLearnersStay } from "@/features/landing/WhyLearnersStay";
import { getDictionary } from "@/lib/i18n";
import { absoluteUrl, pageMetadata, SITE_NAME } from "@/lib/seo";
import { resolveLocale } from "@/server/locale";

/**
 * Served from cache and rebuilt in the background at most once a minute: a visit costs the server almost nothing,
 * which is what keeps the page quick on the small free instance and when a link is shared in a chat.
 * Everything here is the same for every visitor; who is signed in is worked out in the browser (HeaderAuth).
 */
export const revalidate = 60;

/**
 * Not built at deploy time: the build has no database, so a page made then would show demo data to the first visitor.
 * Declaring no pre-built locales (and none in the locale layout) makes it render on the first request, with the real
 * data, and be cached from then on.
 */
export const dynamicParams = true;
export function generateStaticParams() {
  return [];
}

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const locale = await resolveLocale(params);
  return pageMetadata({ locale, path: "", ...getDictionary(locale).meta, absoluteTitle: true });
}

export default async function LandingPage({ params }: { params: Promise<{ locale: string }> }) {
  const locale = await resolveLocale(params);
  // Who runs the site and what it is called. No ratings or reviews here: search engines accept only real ones.
  const organization = {
    "@type": "EducationalOrganization",
    "@id": absoluteUrl("/#organization"),
    name: SITE_NAME,
    url: absoluteUrl("/"),
    logo: absoluteUrl("/logo.png"),
    areaServed: { "@type": "Country", name: "Tajikistan" },
  };
  const website = {
    "@type": "WebSite",
    "@id": absoluteUrl("/#website"),
    name: SITE_NAME,
    url: absoluteUrl("/"),
    inLanguage: locale,
    description: getDictionary(locale).meta.description,
    publisher: { "@id": organization["@id"] },
  };
  return (
    <>
      <JsonLd data={{ "@context": "https://schema.org", "@graph": [organization, website] }} />
      <Hero locale={locale} />
      <BrandMarquee locale={locale} />
      <WhyLearnersStay locale={locale} />
      <CareerSection locale={locale} />
      <LivePromoBand locale={locale} />
      <InstructorsSection locale={locale} />
      <Testimonials locale={locale} />
      <CtaSection locale={locale} />
    </>
  );
}
