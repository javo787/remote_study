import { CircleCheckBig, MessageSquareText, UserRoundCheck } from "lucide-react";
import { getDictionary } from "@/lib/i18n";
import type { Locale } from "@/types";

const ACCENTS = ["#ff6a3d", "#7c5cff", "#ff8a3d"] as const;
const ICONS = [UserRoundCheck, CircleCheckBig, MessageSquareText] as const;

export function WhyLearnersStay({ locale }: { locale: Locale }) {
  const w = getDictionary(locale).public.why;
  return (
    <section className="relative overflow-hidden py-20 sm:py-28">
      <span aria-hidden="true" className="absolute -start-24 top-10 size-72 rounded-full border border-brand/15" />
      <span aria-hidden="true" className="absolute -start-12 top-22 size-48 rounded-full border border-brand/15" />
      <span aria-hidden="true" className="dot-grid absolute end-10 top-24 hidden h-16 w-20 text-brand/35 md:block" />
      <div className="relative mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="text-center">
          <span className="mx-auto block h-1 w-6 rounded-full bg-brand" aria-hidden="true" />
          <h2 className="mt-4 text-balance text-3xl font-bold tracking-tight text-ink sm:text-5xl">{w.title}</h2>
          <p className="mx-auto mt-4 max-w-2xl text-balance text-base text-muted sm:text-lg">{w.subtitle}</p>
        </div>
        <ul className="mt-14 grid gap-6 md:grid-cols-3">
          {w.items.map((item, i) => {
            const accent = ACCENTS[i % ACCENTS.length]!;
            const Icon = ICONS[i % ICONS.length]!;
            return (
              <li key={item.title} className="relative overflow-hidden rounded-[28px] bg-surface p-8 shadow-soft ring-1 ring-line/50">
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0"
                  style={{ background: `radial-gradient(circle at 0% 0%, ${accent}26, transparent 55%)` }}
                />
                <span
                  className="relative flex size-16 items-center justify-center rounded-2xl"
                  style={{ background: `${accent}1f`, color: accent }}
                  aria-hidden="true"
                >
                  <Icon className="size-7" />
                </span>
                <h3 className="relative mt-8 text-balance text-xl font-bold leading-snug text-ink">{item.title}</h3>
                <span className="relative mt-4 block h-1 w-11 rounded-full" style={{ background: accent }} aria-hidden="true" />
                <p className="relative mt-5 text-[15px] leading-relaxed text-muted">{item.body}</p>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}
