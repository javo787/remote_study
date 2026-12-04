import { Droplet, Hexagon, Layers, Mountain, Pointer, Square, type LucideIcon } from "lucide-react";
import { getDictionary } from "@/lib/i18n";
import type { Locale } from "@/types";

// Placeholder names for the "trusted by" strip — replace with real partner logos before launch.
const BRANDS: Array<{ name: string; icon: LucideIcon }> = [
  { name: "Everlern", icon: Layers },
  { name: "Kaptio", icon: Hexagon },
  { name: "Mindtide", icon: Droplet },
  { name: "Nordvale", icon: Mountain },
  { name: "Skillvane", icon: Pointer },
  { name: "Lumenly", icon: Square },
];

export function BrandMarquee({ locale }: { locale: Locale }) {
  const t = getDictionary(locale);
  const track = (hidden: boolean) => (
    <ul className="flex shrink-0 items-center gap-14 pe-14" aria-hidden={hidden || undefined}>
      {BRANDS.map(({ name, icon: Icon }) => (
        <li key={name} className="flex items-center gap-3 text-ink">
          <Icon className="size-6" strokeWidth={2.4} aria-hidden="true" />
          <span className="text-lg font-bold tracking-tight">{name}</span>
          <span className="ms-11 size-1.5 rounded-full bg-[#ffb02e]" aria-hidden="true" />
        </li>
      ))}
    </ul>
  );

  return (
    <section aria-label={t.public.hero.trust} className="relative">
      <div className="border-y border-line/60 bg-[var(--cream-2)] py-6">
        <p className="mb-4 text-center text-xs font-semibold uppercase tracking-[0.16em] text-muted">{t.public.hero.trust}</p>
        <div dir="ltr" className="overflow-hidden [mask-image:linear-gradient(to_right,transparent,#000_8%,#000_92%,transparent)]">
          <div className="flex w-max animate-marquee motion-reduce:animate-none">
            {track(false)}
            {track(true)}
          </div>
        </div>
      </div>
    </section>
  );
}
