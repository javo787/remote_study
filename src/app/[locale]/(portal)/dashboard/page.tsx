import { Search } from "lucide-react";
import type { Metadata } from "next";
import { Suspense } from "react";
import { ButtonLink } from "@/components/ui/Button";
import { PageHeader } from "@/components/ui/PageHeader";
import { OverviewSections } from "@/features/student/OverviewSections";
import { OverviewSkeleton, TodaySkeleton } from "@/features/student/Skeletons";
import { TodaySection } from "@/features/student/TodaySection";
import { JoinCourseCard } from "@/features/tests/StudentControls";
import { dayPart } from "@/lib/date";
import { fmt, getDictionary, withLocale } from "@/lib/i18n";
import { verifySession } from "@/server/auth";
import { hasCourse } from "@/server/dal/tests.dal";
import { resolveLocale } from "@/server/locale";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const locale = await resolveLocale(params);
  return { title: getDictionary(locale).nav.items.overview };
}

/**
 * The first screen is sent as soon as the greeting is ready; "Today" and the numbers stream in behind it, each as soon as
 * its own data arrives (they are read side by side and share their queries, see _mine.ts).
 */
export default async function StudentOverviewPage({ params }: { params: Promise<{ locale: string }> }) {
  const locale = await resolveLocale(params);
  const t = getDictionary(locale);
  const o = t.student.overview;
  const user = await verifySession(locale);
  const student = user.role === "student";
  const enrolled = student ? await hasCourse() : true;
  const firstName = user.name.split(" ")[0] ?? user.name;

  return (
    <>
      <PageHeader
        title={fmt(o.greeting, { greeting: t.common.greeting[dayPart()], name: firstName })}
        subtitle={o.subtitle}
        actions={
          <ButtonLink href={withLocale(locale, "/courses")} variant="outline">
            <Search className="size-4" aria-hidden="true" />
            {t.student.courses.browse}
          </ButtonLink>
        }
      />

      {/* A new student starts here: the code field is the first thing, and goes away once there is a course. */}
      <JoinCourseCard enrolled={enrolled} />

      {student && enrolled && (
        <Suspense fallback={<TodaySkeleton />}>
          <TodaySection locale={locale} />
        </Suspense>
      )}
      <Suspense fallback={<OverviewSkeleton />}>
        <OverviewSections locale={locale} />
      </Suspense>
    </>
  );
}
