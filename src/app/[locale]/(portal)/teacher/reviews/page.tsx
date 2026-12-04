import { EyeOff, MessageSquareText, Search, Star, StarHalf } from "lucide-react";
import type { Metadata } from "next";
import { Field, Input, Select } from "@/components/ui/Form";
import { FilterForm } from "@/components/ui/FilterForm";
import { PageHeader } from "@/components/ui/PageHeader";
import { Pagination, paginate } from "@/components/ui/Pagination";
import { KpiStatCard } from "@/features/analytics/KpiStatCard";
import { ReviewsTable } from "@/features/courses/ReviewsTable";
import { fmt, getDictionary, withLocale } from "@/lib/i18n";
import { listManagedCourses, listManagedReviews } from "@/server/dal/courses.dal";
import { resolveLocale } from "@/server/locale";

const STATUSES = ["published", "pending", "hidden"] as const;

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const locale = await resolveLocale(params);
  return { title: getDictionary(locale).teacher.reviews.title };
}

export default async function TeacherReviewsPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const locale = await resolveLocale(params);
  const sp = await searchParams;
  const t = getDictionary(locale);
  const r = t.teacher.reviews;
  const q = sp.q?.trim() || undefined;
  const status = STATUSES.find((x) => x === sp.status);
  const rating = [1, 2, 3, 4, 5].find((x) => String(x) === sp.rating);
  const courses = await listManagedCourses();
  const courseId = courses.find((c) => c.id === sp.course)?.id;

  const [all, filtered] = await Promise.all([listManagedReviews(), listManagedReviews({ q, status, rating, courseId })]);
  const { rows, page, pageCount } = paginate(filtered, Number(sp.page) || 1, 8);
  const avg = all.length ? all.reduce((n, x) => n + x.rating, 0) / all.length : 0;
  const basePath = withLocale(locale, "/teacher/reviews");

  return (
    <>
      <PageHeader title={r.title} subtitle={r.subtitle} />
      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiStatCard label={r.kpi.total} value={all.length} icon={<MessageSquareText />} />
        <KpiStatCard label={r.kpi.published} value={all.filter((x) => x.status === "published").length} icon={<Star />} />
        <KpiStatCard label={r.kpi.hidden} value={all.filter((x) => x.status === "hidden").length} icon={<EyeOff />} />
        <KpiStatCard label={r.kpi.average} value={avg ? avg.toFixed(1) : "–"} icon={<StarHalf />} />
      </div>
      <FilterForm action={basePath} applyLabel={t.common.filter} resetLabel={t.common.reset}>
        <Field label={r.filters.search} htmlFor="q" className="[&>label]:sr-only">
          <Input id="q" name="q" type="search" icon={<Search />} placeholder={r.filters.searchPlaceholder} defaultValue={q ?? ""} />
        </Field>
        <Field label={r.filters.status} htmlFor="status" className="[&>label]:sr-only">
          <Select id="status" name="status" defaultValue={status ?? ""}>
            <option value="">{r.filters.status}</option>
            {STATUSES.map((x) => (
              <option key={x} value={x}>
                {t.status[x]}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={r.filters.rating} htmlFor="rating" className="[&>label]:sr-only">
          <Select id="rating" name="rating" defaultValue={rating ? String(rating) : ""}>
            <option value="">{r.filters.rating}</option>
            {[5, 4, 3, 2, 1].map((x) => (
              <option key={x} value={x}>
                {"★".repeat(x)}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={r.filters.course} htmlFor="course" className="[&>label]:sr-only">
          <Select id="course" name="course" defaultValue={courseId ?? ""}>
            <option value="">{r.filters.course}</option>
            {courses.map((c) => (
              <option key={c.id} value={c.id}>
                {c.title}
              </option>
            ))}
          </Select>
        </Field>
      </FilterForm>
      <ReviewsTable
        rows={rows}
        locale={locale}
        footer={<Pagination page={page} pageCount={pageCount} basePath={basePath} params={{ q, status, rating: rating ? String(rating) : undefined, course: courseId }} labels={{ previous: t.common.previous, next: t.common.next, page: (n) => fmt(t.common.page, { n }) }} />}
      />
    </>
  );
}
