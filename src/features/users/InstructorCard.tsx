import { ArrowRight, BookOpen } from "lucide-react";
import Link from "@/components/ui/Link";
import { Avatar } from "@/components/ui/Avatar";
import { Rating } from "@/components/ui/Rating";
import { RimCard } from "@/components/ui/RimCard";
import { instructorCopy } from "@/features/users/instructor-copy";
import { fmt, getDictionary, withLocale } from "@/lib/i18n";
import type { Locale } from "@/types";

export interface InstructorCardData {
  id: string;
  name: string;
  hue: number;
  avatar?: string;
  headline?: string;
  rating?: number;
  reviewsCount?: number;
  courses?: number;
}

/** Public instructor tile. "View profile" opens the teacher's page (no private data shown). */
export function InstructorCard({ instructor, locale }: { instructor: InstructorCardData; locale: Locale }) {
  const t = getDictionary(locale);
  const href = withLocale(locale, `/instructors/${instructor.id}`);
  return (
    <RimCard as="article" interactive className="group flex flex-col items-center text-center">
      <Avatar src={instructor.avatar} name={instructor.name} hue={instructor.hue} size="xl" className="ring-4 ring-brand/15" />
      <h3 className="mt-4 text-lg font-semibold text-ink">{instructor.name}</h3>
      {instructor.headline && <p className="mt-1 text-sm text-muted">{instructor.headline}</p>}
      <div className="mt-3 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-sm">
        {instructor.reviewsCount ? (
          <Rating value={instructor.rating ?? 0} count={fmt(t.public.instructors.reviewsCount, { n: instructor.reviewsCount }).replace(/[()]/g, "")} />
        ) : (
          <span className="font-semibold text-ink">{instructorCopy[locale].fresh}</span>
        )}
        {instructor.courses !== undefined && (
          <span className="inline-flex items-center gap-1 text-muted">
            <BookOpen className="size-3.5" aria-hidden="true" />
            {fmt(t.catalog.instructors.courses, { n: instructor.courses })}
          </span>
        )}
      </div>
      <Link
        href={href}
        className="mt-5 inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-sm font-semibold text-brand-ink ring-1 ring-brand/30 transition hover:bg-brand-dim after:absolute after:inset-0 after:content-['']"
      >
        {t.public.instructors.viewProfile}
        <ArrowRight className="size-4 flip-rtl" aria-hidden="true" />
      </Link>
    </RimCard>
  );
}
