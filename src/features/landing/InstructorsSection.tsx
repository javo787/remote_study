import { ArrowRight } from "lucide-react";
import { ButtonLink } from "@/components/ui/Button";
import { InstructorCard } from "@/features/users/InstructorCard";
import { getDictionary, withLocale } from "@/lib/i18n";
import { listInstructors } from "@/server/dal/users.dal";
import type { Locale } from "@/types";

export async function InstructorsSection({ locale }: { locale: Locale }) {
  const t = getDictionary(locale);
  const instructors = await listInstructors({ limit: 4 });
  return (
    <section className="py-20 sm:py-24">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-2xl text-center">
          <p className="eyebrow">{t.public.instructors.eyebrow}</p>
          <h2 className="mt-3 text-balance text-3xl font-bold tracking-tight text-ink sm:text-5xl">
            {t.public.instructors.title} <span className="text-brand">{t.public.instructors.highlight}</span>
          </h2>
          <p className="mt-4 text-muted sm:text-lg">{t.public.instructors.body}</p>
        </div>
        <ul className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {instructors.map((i) => (
            <li key={i.id} className="relative flex">
              <InstructorCard instructor={i} locale={locale} />
            </li>
          ))}
        </ul>
        <div className="mt-10 flex justify-center">
          <ButtonLink href={withLocale(locale, "/instructors")} variant="outline" size="lg">
            {t.public.instructors.viewAll}
            <ArrowRight className="size-4 flip-rtl" aria-hidden="true" />
          </ButtonLink>
        </div>
      </div>
    </section>
  );
}
