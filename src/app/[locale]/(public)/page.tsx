import { BrandMarquee } from "@/features/landing/BrandMarquee";
import { CareerSection } from "@/features/landing/CareerSection";
import { CtaSection } from "@/features/landing/CtaSection";
import { Hero } from "@/features/landing/Hero";
import { InstructorsSection } from "@/features/landing/InstructorsSection";
import { LivePromoBand } from "@/features/landing/LivePromoBand";
import { Testimonials } from "@/features/landing/Testimonials";
import { WhyLearnersStay } from "@/features/landing/WhyLearnersStay";
import { resolveLocale } from "@/server/locale";

export default async function LandingPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ category?: string }> }) {
  const locale = await resolveLocale(params);
  const { category } = await searchParams;
  return (
    <>
      <Hero locale={locale} />
      <BrandMarquee locale={locale} />
      <WhyLearnersStay locale={locale} />
      <CareerSection locale={locale} categoryId={category} />
      <LivePromoBand locale={locale} />
      <InstructorsSection locale={locale} />
      <Testimonials locale={locale} />
      <CtaSection locale={locale} />
    </>
  );
}
