import Link from "@/components/ui/Link";
import { Avatar } from "@/components/ui/Avatar";
import { Rating } from "@/components/ui/Rating";
import { formatCurrency } from "@/lib/date";
import { categoryName, getDictionary, withLocale } from "@/lib/i18n";
import type { listInstructors } from "@/server/dal/users.dal";
import type { Locale } from "@/types";
import { instructorCopy } from "./instructor-copy";

type Teacher = Awaited<ReturnType<typeof listInstructors>>[number];

/** One teacher in the directory: who, what they teach, proof, price. The whole row opens the profile. */
export function InstructorRow({ teacher: i, locale, showPrice }: { teacher: Teacher; locale: Locale; showPrice: boolean }) {
  const t = getDictionary(locale);
  const c = instructorCopy[locale];
  const price = i.priceFrom === undefined ? null : i.priceFrom === 0 ? t.common.free : formatCurrency(i.priceFrom, locale);
  return (
    <article className="relative grid grid-cols-[auto_1fr] gap-4 rounded-3xl bg-surface p-4 ring-1 ring-line/70 transition hover:ring-brand/50 sm:p-6 md:grid-cols-[auto_1fr_12rem] md:gap-6">
      <Avatar src={i.avatar} name={i.name} hue={i.hue} size="xl" className="!rounded-2xl sm:!size-32" />
      <div className="min-w-0">
        <h2 className="text-lg font-bold text-ink sm:text-xl">
          <Link href={withLocale(locale, `/instructors/${i.id}`)} className="after:absolute after:inset-0 after:content-['']">{i.name}</Link>
        </h2>
        {i.headline && <p className="mt-0.5 text-sm font-medium text-ink-2">{i.headline}</p>}
        <p className="mt-2 text-sm text-brand-ink">{i.subjects.map((id) => categoryName(t, id, id)).join(", ")}</p>
        {i.bio && <p className="mt-2 line-clamp-3 text-sm text-muted">{i.bio}</p>}
      </div>
      <div className="col-span-2 flex flex-wrap items-center justify-between gap-3 border-t border-line/70 pt-3 text-sm text-muted md:col-span-1 md:flex-col md:items-end md:justify-start md:border-0 md:pt-0">
        {i.reviewsCount ? <Rating value={i.rating ?? 0} count={String(i.reviewsCount)} /> : <span className="font-semibold text-ink">{c.fresh}</span>}
        {i.students > 0 && <span>{c.students}: {i.students}</span>}
        {showPrice && price && <span className="text-lg font-bold text-ink">{c.from === "boshlab" ? `${price}dan` : `${c.from} ${price}`}</span>}
        <span className="rounded-full bg-brand px-4 py-2 font-semibold text-[var(--on-primary)]">{c.profile}</span>
      </div>
    </article>
  );
}
