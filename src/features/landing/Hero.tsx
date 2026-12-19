import { BookOpen, GraduationCap, MessageCircle, Radio, Search, Users } from "lucide-react";
import { Avatar } from "@/components/ui/Avatar";
import { IconChip } from "@/components/ui/IconChip";
import { RimCard } from "@/components/ui/RimCard";
import { formatNumber } from "@/lib/date";
import { getDictionary, withLocale } from "@/lib/i18n";
import { publicCatalogStats } from "@/server/dal/courses.dal";
import type { Locale } from "@/types";

export async function Hero({ locale }: { locale: Locale }) {
  const t = getDictionary(locale);
  const h = t.public.hero;
  const stats = await publicCatalogStats();
  const items = [
    { icon: <Users />, value: stats.students, label: h.students },
    { icon: <BookOpen />, value: stats.courses, label: h.courses },
    { icon: <GraduationCap />, value: stats.instructors, label: h.instructors },
  ];

  return (
    <section className="relative isolate overflow-hidden">
      <div className="mx-auto grid max-w-7xl items-center gap-12 px-4 pb-20 pt-12 sm:px-6 lg:grid-cols-[1.05fr_1fr] lg:gap-8 lg:px-8 lg:pb-28 lg:pt-16">
        <div className="min-w-0">
          <h1>
            <span className="block text-[clamp(3.75rem,11vw,7.25rem)] font-extrabold leading-[0.95] tracking-tighter text-ink">
              Anvil <span className="text-gradient-brand block w-fit pb-1">Academy</span>
            </span>{" "}
            <span className="mt-3 block text-xl font-bold text-brand sm:text-2xl">{h.tagline}</span>
          </h1>
          <p className="mt-5 max-w-xl text-pretty text-base leading-relaxed text-muted sm:text-lg">{h.body}</p>

          <form action={withLocale(locale, "/courses")} method="get" role="search" className="mt-8 flex max-w-xl items-center gap-2 rounded-full bg-surface p-2 shadow-soft ring-1 ring-line/70">
            <label htmlFor="hero-search" className="sr-only">
              {h.search}
            </label>
            <Search className="ms-3 size-5 shrink-0 text-brand" aria-hidden="true" />
            <input
              id="hero-search"
              name="q"
              type="search"
              autoComplete="off"
              placeholder={h.searchPlaceholder}
              className="h-11 min-w-0 flex-1 bg-transparent px-1 text-[15px] text-ink outline-none placeholder:text-muted"
            />
            <button
              type="submit"
              // The word is hidden on a phone, which would leave a button with only an icon and no name.
              aria-label={h.search}
              className="inline-flex h-11 shrink-0 items-center gap-2 rounded-full bg-brand px-5 text-sm font-semibold text-[var(--on-primary)] shadow-sm transition hover:bg-brand-strong"
            >
              <Search className="size-4" aria-hidden="true" />
              <span className="hidden sm:inline">{h.search}</span>
            </button>
          </form>

          <dl className="mt-8 grid max-w-xl grid-cols-3 gap-3">
            {items.map((s) => (
              <RimCard key={s.label} pad="none" className="flex min-w-0 flex-col items-center gap-3 px-1 py-3 text-center sm:flex-row sm:p-4 sm:text-start">
                <IconChip size="md" tone="accent">
                  {s.icon}
                </IconChip>
                <div>
                  <dd className="text-xl font-bold leading-none text-ink tabular-nums">{formatNumber(s.value, locale)}</dd>
                  <dt className="mt-1 text-[11px] text-muted sm:text-[13px]">{s.label}</dt>
                </div>
              </RimCard>
            ))}
          </dl>
        </div>

        <LiveClassMock locale={locale} />
      </div>
    </section>
  );
}

/** Decorative "live class" scene: pure CSS/SVG, no video or remote images. */
function LiveClassMock({ locale }: { locale: Locale }) {
  const h = getDictionary(locale).public.hero;
  return (
    <div aria-hidden="true" className="relative mx-auto aspect-square w-full max-w-[520px] lg:max-w-none">
      <svg viewBox="0 0 520 520" className="absolute inset-0 size-full text-brand" fill="none">
        <circle cx="260" cy="250" r="236" stroke="currentColor" strokeOpacity="0.45" strokeWidth="1.5" strokeDasharray="520 960" strokeDashoffset="-80" />
        <circle cx="260" cy="270" r="214" stroke="currentColor" strokeOpacity="0.3" strokeWidth="1.5" strokeDasharray="300 1045" strokeDashoffset="-620" />
        <circle cx="436" cy="96" r="5" fill="currentColor" fillOpacity="0.8" />
        <circle cx="478" cy="170" r="9" stroke="currentColor" strokeOpacity="0.5" />
        <circle cx="86" cy="396" r="4" fill="currentColor" fillOpacity="0.7" />
        <path d="M120 120l8 14 14 8-14 8-8 14-8-14-14-8 14-8z" stroke="currentColor" strokeOpacity="0.55" />
      </svg>
      <span className="dot-grid absolute start-4 top-[46%] h-20 w-24 text-brand/40" />

      <div className="absolute inset-x-[7%] top-[16%] animate-rise-in">
        <div className="rounded-[26px] bg-surface p-3 shadow-[0_30px_60px_-24px_rgb(15_15_66/0.35)] ring-1 ring-line/70">
          <div className="relative aspect-[16/10] overflow-hidden rounded-[18px] bg-gradient-to-br from-[#0f0f42] via-[#2b1b5e] to-[#ff6a3d]">
            <span className="absolute -end-10 -top-12 size-44 rounded-full bg-white/10" />
            <span className="absolute -bottom-14 start-6 size-40 rounded-full bg-black/10" />
            <span className="absolute start-3 top-3 inline-flex items-center gap-1.5 rounded-full bg-white px-2.5 py-1 text-[11px] font-bold text-[#c2410c]">
              <Radio className="size-3" />
              <span className="relative flex size-1.5">
                <span className="absolute inline-flex size-full animate-ping rounded-full bg-red-500 opacity-75 motion-reduce:animate-none" />
                <span className="relative inline-flex size-1.5 rounded-full bg-red-500" />
              </span>
              {h.liveBadge}
            </span>
            <div className="absolute inset-0 flex items-center justify-center">
              <Avatar name="Emily Davis" hue={18} size="xl" className="ring-4 ring-white/30" />
            </div>
            <div className="absolute inset-x-3 bottom-3 flex items-center gap-2">
              <span className="h-1 flex-1 overflow-hidden rounded-full bg-white/25">
                <span className="block h-full w-2/5 rounded-full bg-white" />
              </span>
              <span className="text-[10px] font-semibold text-white/80">LIVE</span>
            </div>
          </div>
          <div className="flex items-center justify-between gap-3 px-2 pb-1.5 pt-3.5">
            <div className="min-w-0">
              <p className="truncate text-[15px] font-semibold text-ink">{h.liveTitle}</p>
              <p className="mt-0.5 truncate text-xs text-muted">{h.liveMeta}</p>
            </div>
            <div className="flex shrink-0 -space-x-2 rtl:space-x-reverse">
              {[18, 210, 150].map((hue, i) => (
                <Avatar key={hue} name={["Ana", "Ben", "Cy"][i]!} hue={hue} size="xs" className="ring-2 ring-surface" />
              ))}
            </div>
          </div>
        </div>
      </div>

      <div className="absolute bottom-[10%] start-[2%] flex max-w-[62%] animate-rise-in items-start gap-2.5 rounded-2xl bg-surface p-3 shadow-soft ring-1 ring-line/70 [animation-delay:200ms]">
        <Avatar name="Lena Kim" hue={262} size="sm" />
        <div className="min-w-0">
          <p className="flex items-center gap-1 text-[11px] font-semibold text-brand-ink">
            <MessageCircle className="size-3" /> Q&amp;A
          </p>
          <p className="mt-0.5 text-[13px] leading-snug text-ink-2">{h.chat}</p>
        </div>
      </div>
    </div>
  );
}
