import { Quote, Star } from "lucide-react";
import { Avatar } from "@/components/ui/Avatar";
import { RimCard } from "@/components/ui/RimCard";
import { compactNumber } from "@/lib/date";
import { getDictionary } from "@/lib/i18n";
import { publicCatalogStats } from "@/server/dal/courses.dal";
import type { Locale } from "@/types";

export async function Testimonials({ locale }: { locale: Locale }) {
  const t = getDictionary(locale);
  const s = t.public.testimonials;
  const stats = await publicCatalogStats();
  const items = [
    { value: "4.9/5", label: s.stats.rating },
    { value: `${compactNumber(Math.max(stats.students, 10_000), locale)}+`, label: s.stats.learners },
    { value: "98%", label: s.stats.completion },
  ];
  return (
    <section className="bg-[var(--cream-2)] py-20 sm:py-24">
      <div className="mx-auto grid max-w-7xl items-center gap-12 px-4 sm:px-6 lg:grid-cols-[1fr_1.1fr] lg:px-8">
        <div>
          <p className="eyebrow">{s.eyebrow}</p>
          <h2 className="mt-3 text-balance text-3xl font-bold tracking-tight text-ink sm:text-5xl">{s.title}</h2>
          <p className="mt-4 max-w-lg text-muted sm:text-lg">{s.body}</p>
          <dl className="mt-10 grid grid-cols-3 gap-4">
            {items.map((i) => (
              <div key={i.label}>
                <dt className="order-2 mt-1 text-xs text-muted sm:text-sm">{i.label}</dt>
                <dd className="text-2xl font-bold text-ink sm:text-4xl">{i.value}</dd>
              </div>
            ))}
          </dl>
        </div>
        <RimCard as="figure" pad="lg" className="relative !rounded-[28px] sm:p-10">
          <Quote className="size-10 text-brand/30" aria-hidden="true" />
          <div className="mt-4 flex gap-0.5" role="img" aria-label="5 / 5">
            {Array.from({ length: 5 }, (_, i) => (
              <Star key={i} className="size-5 fill-[#f5a524] text-[#f5a524]" aria-hidden="true" />
            ))}
          </div>
          <blockquote className="mt-5 text-lg leading-relaxed text-ink sm:text-xl">{s.quote}</blockquote>
          <figcaption className="mt-8 flex items-center gap-3">
            <Avatar name={s.author} hue={330} size="md" />
            <div>
              <p className="font-semibold text-ink">{s.author}</p>
              <p className="text-sm text-muted">{s.role}</p>
            </div>
          </figcaption>
        </RimCard>
      </div>
    </section>
  );
}
