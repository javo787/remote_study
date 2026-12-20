import { ArrowRight, Check, Radio } from "lucide-react";
import { Avatar } from "@/components/ui/Avatar";
import { ButtonLink } from "@/components/ui/Button";
import { Rating } from "@/components/ui/Rating";
import { getDictionary, withLocale } from "@/lib/i18n";
import { listPublicCourses } from "@/server/dal/courses.dal";
import type { Locale } from "@/types";

export async function LivePromoBand({ locale }: { locale: Locale }) {
  const t = getDictionary(locale);
  const l = t.public.live;
  const live = await listPublicCourses({ format: "live", limit: 3 });

  return (
    <section className="px-4 py-16 sm:px-6 sm:py-20 lg:px-8">
      <div className="relative isolate mx-auto grid max-w-7xl gap-10 overflow-hidden rounded-[32px] bg-brand-navy p-8 text-white sm:p-12 lg:grid-cols-[1.1fr_1fr] lg:items-center lg:p-16">
        <span aria-hidden="true" className="absolute -end-24 -top-24 -z-10 size-96 rounded-full border border-brand/30" />
        <span aria-hidden="true" className="absolute -bottom-32 start-1/3 -z-10 size-96 rounded-full bg-brand/15 blur-3xl" />
        <span aria-hidden="true" className="dot-grid absolute start-8 top-8 -z-10 h-16 w-24 text-white/20" />

        <div>
          <p className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3.5 py-1.5 text-xs font-semibold uppercase tracking-[0.16em] text-white/90">
            <Radio className="size-3.5 text-brand" aria-hidden="true" />
            {l.eyebrow}
          </p>
          <h2 className="mt-5 text-balance text-3xl font-bold leading-tight tracking-tight sm:text-5xl">{l.title}</h2>
          <p className="mt-4 max-w-xl text-base leading-relaxed text-white/75 sm:text-lg">{l.body}</p>
          <ul className="mt-6 space-y-3">
            {l.points.map((p) => (
              <li key={p} className="flex items-start gap-3 text-[15px] text-white/90">
                <span className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full bg-brand text-white">
                  <Check className="size-3" strokeWidth={3} aria-hidden="true" />
                </span>
                {p}
              </li>
            ))}
          </ul>
          <ButtonLink href={`${withLocale(locale, "/courses")}?format=live`} size="lg" className="mt-8">
            {l.cta}
            <ArrowRight className="size-4 flip-rtl" aria-hidden="true" />
          </ButtonLink>
        </div>

        {live.length > 0 && (
          <ul className="space-y-3">
            {live.map((c, i) => (
              <li
                key={c.id}
                className="flex items-center gap-4 rounded-2xl bg-white/[0.07] p-4 ring-1 ring-white/10 backdrop-blur-sm"
                style={{ marginInlineStart: `${i * 1.25}rem` }}
              >
                <Avatar src={c.instructor.avatar} name={c.instructor.name} hue={c.instructor.hue} size="md" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[15px] font-semibold">{c.title}</p>
                  <p className="mt-0.5 truncate text-[13px] text-white/60">{c.instructor.name}</p>
                </div>
                <div className="flex shrink-0 flex-col items-end gap-1.5">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-brand px-2.5 py-1 text-[11px] font-bold">
                    <span className="size-1.5 rounded-full bg-white" aria-hidden="true" />
                    {t.format.live}
                  </span>
                  <Rating value={c.rating} className="!text-white [&_svg]:size-3" />
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
