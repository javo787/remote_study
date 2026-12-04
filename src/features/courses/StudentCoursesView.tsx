import { Award, Gauge, Library, Search, CirclePlay } from "lucide-react";
import { Field, Input, Select } from "@/components/ui/Form";
import { FilterForm } from "@/components/ui/FilterForm";
import { Pagination, paginate } from "@/components/ui/Pagination";
import { PageHeader } from "@/components/ui/PageHeader";
import { KpiStatCard } from "@/features/analytics/KpiStatCard";
import { fmt, getDictionary, withLocale } from "@/lib/i18n";
import { getStudentCourses, summarize } from "@/server/dal/courses.dal";
import type { Locale } from "@/types";
import { StudentCoursesTable } from "./StudentCoursesTable";

const STATES = ["notStarted", "inProgress", "completed"] as const;
type State = (typeof STATES)[number];
const PAGE_SIZE = 8;

/** Body of /dashboard/courses/{live,recorded}: KPIs, URL-driven filters, table, pager. */
export async function StudentCoursesView({
  format,
  locale,
  searchParams,
}: {
  format: "live" | "recorded";
  locale: Locale;
  searchParams: Record<string, string | undefined>;
}) {
  const t = getDictionary(locale);
  const c = t.student.courses;
  const q = searchParams.q?.trim() || undefined;
  const status = STATES.find((s): s is State => s === searchParams.status);
  const instructor = searchParams.instructor || undefined;
  const page = Number(searchParams.page) || 1;

  const all = await getStudentCourses({ format });
  const filtered = await getStudentCourses({ format, q, status, instructor });
  const stats = summarize(all);
  const instructors = [...new Map(all.map((x) => [x.instructor.id, x.instructor])).values()].sort((a, b) => a.name.localeCompare(b.name));
  const { rows, page: current, pageCount } = paginate(filtered, page, PAGE_SIZE);
  const basePath = withLocale(locale, `/dashboard/courses/${format}`);
  const copy = format === "live" ? c.live : c.recorded;

  return (
    <>
      <PageHeader title={copy.title} subtitle={copy.subtitle} />

      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiStatCard label={c.kpi.enrolled} value={stats.enrolled} icon={<Library />} />
        <KpiStatCard label={c.kpi.inProgress} value={stats.inProgress} icon={<CirclePlay />} />
        <KpiStatCard label={c.kpi.completed} value={stats.completed} icon={<Award />} />
        <KpiStatCard label={c.kpi.completionRate} value={`${stats.completionRate}%`} icon={<Gauge />} />
      </div>

      <FilterForm action={basePath} applyLabel={t.common.filter} resetLabel={t.common.reset}>
        <Field label={t.common.search} htmlFor="q" className="[&>label]:sr-only">
          <Input id="q" name="q" type="search" icon={<Search />} placeholder={c.filters.search} defaultValue={q ?? ""} />
        </Field>
        <Field label={t.common.status} htmlFor="status" className="[&>label]:sr-only">
          <Select id="status" name="status" defaultValue={status ?? ""}>
            <option value="">{c.filters.status}</option>
            {STATES.map((s) => (
              <option key={s} value={s}>
                {t.status[s]}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t.common.instructor} htmlFor="instructor" className="[&>label]:sr-only">
          <Select id="instructor" name="instructor" defaultValue={instructor ?? ""}>
            <option value="">{c.filters.instructor}</option>
            {instructors.map((i) => (
              <option key={i.id} value={i.id}>
                {i.name}
              </option>
            ))}
          </Select>
        </Field>
      </FilterForm>

      <StudentCoursesTable
        courses={rows}
        locale={locale}
        footer={
          <Pagination
            page={current}
            pageCount={pageCount}
            basePath={basePath}
            params={{ q, status, instructor }}
            labels={{ previous: t.common.previous, next: t.common.next, page: (n) => fmt(t.common.page, { n }) }}
          />
        }
      />
    </>
  );
}
