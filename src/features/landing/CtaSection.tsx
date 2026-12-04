import { ArrowRight, BookOpenCheck, Clock, GraduationCap, Rocket } from "lucide-react";
import { ButtonLink } from "@/components/ui/Button";
import { getDictionary, withLocale } from "@/lib/i18n";
import type { Locale } from "@/types";

const ICONS = [GraduationCap, BookOpenCheck, Clock] as const;

export function CtaSection({ locale }: { locale: Locale }) {
  const t = getDictionary(locale);
  const c = t.public.cta;
  return (
    <section className="py-20 sm:py-24">
      <div className="mx-auto grid max-w-7xl items-center gap-12 px-4 sm:px-6 lg:grid-cols-2 lg:px-8">
        <div>
          <p className="eyebrow">{c.eyebrow}</p>
          <h2 className="mt-3 text-balance text-3xl font-bold tracking-tight text-ink sm:text-5xl">
            {c.title} <span className="text-brand">{c.highlight}</span>
          </h2>
          <p className="mt-4 max-w-lg text-muted sm:text-lg">{c.body}</p>
          <ul className="mt-8 space-y-5">
            {c.features.map((f, i) => {
              const Icon = ICONS[i % ICONS.length]!;
              return (
                <li key={f.title} className="flex gap-4">
                  <span className="inline-flex size-12 shrink-0 items-center justify-center rounded-2xl bg-brand-dim text-brand">
                    <Icon className="size-5" aria-hidden="true" />
                  </span>
                  <div>
                    <p className="font-semibold text-ink">{f.title}</p>
                    <p className="text-sm text-muted">{f.body}</p>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
        <div className="relative isolate overflow-hidden rounded-[32px] bg-brand-navy p-8 text-white sm:p-12">
          <span aria-hidden="true" className="absolute -end-16 -top-16 -z-10 size-64 rounded-full bg-brand/25 blur-2xl" />
          <span aria-hidden="true" className="absolute -bottom-24 -start-10 -z-10 size-72 rounded-full border border-white/10" />
          <span aria-hidden="true" className="dot-grid absolute end-8 bottom-8 -z-10 h-16 w-24 text-white/20" />
          <span className="inline-flex size-14 items-center justify-center rounded-2xl bg-brand text-white shadow-[0_10px_30px_-10px_#ff6a3d]">
            <Rocket className="size-6" aria-hidden="true" />
          </span>
          <h3 className="mt-6 text-balance text-2xl font-bold sm:text-3xl">{c.cardTitle}</h3>
          <p className="mt-3 max-w-md text-white/75">{c.cardBody}</p>
          <ButtonLink href={withLocale(locale, "/courses")} size="lg" className="mt-8">
            {c.button}
            <ArrowRight className="size-4 flip-rtl" aria-hidden="true" />
          </ButtonLink>
        </div>
      </div>
    </section>
  );
}
