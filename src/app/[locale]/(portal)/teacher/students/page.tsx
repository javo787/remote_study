import { Award, Gauge, Search, UserRoundCheck, Users } from "lucide-react";
import type { Metadata } from "next";
import { Field, Input, Select } from "@/components/ui/Form";
import { FilterForm } from "@/components/ui/FilterForm";
import { PageHeader } from "@/components/ui/PageHeader";
import { Pagination, paginate } from "@/components/ui/Pagination";
import { KpiStatCard } from "@/features/analytics/KpiStatCard";
import { RosterTable } from "@/features/courses/RosterTable";
import { fmt, getDictionary, withLocale } from "@/lib/i18n";
import { listManagedCourses, listManagedEnrollments } from "@/server/dal/courses.dal";
import { resolveLocale } from "@/server/locale";

const STATES = ["notStarted", "inProgress", "completed"] as const;

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const locale = await resolveLocale(params);
  return { title: getDictionary(locale).teacher.students.title };
}

export default async function TeacherStudentsPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const locale = await resolveLocale(params);
  const sp = await searchParams;
  const t = getDictionary(locale);
  const s = t.teacher.students;
  const q = sp.q?.trim() || undefined;
  const status = STATES.find((x) => x === sp.status);
  const courses = await listManagedCourses();
  const courseId = courses.find((c) => c.id === sp.course)?.id;

  const [all, filtered] = await Promise.all([listManagedEnrollments(), listManagedEnrollments({ q, status, courseId })]);
  const { rows, page, pageCount } = paginate(filtered, Number(sp.page) || 1, 10);
  const completed = all.filter((e) => e.state === "completed").length;
  const basePath = withLocale(locale, "/teacher/students");

  return (
    <>
      <PageHeader title={s.title} subtitle={s.subtitle} />
      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiStatCard label={s.kpi.total} value={all.length} icon={<Users />} />
        <KpiStatCard label={s.kpi.inProgress} value={all.filter((e) => e.state === "inProgress").length} icon={<UserRoundCheck />} />
        <KpiStatCard label={s.kpi.completed} value={completed} icon={<Award />} />
        <KpiStatCard label={s.kpi.completionRate} value={`${all.length ? Math.round((completed / all.length) * 100) : 0}%`} icon={<Gauge />} />
      </div>
      <FilterForm action={basePath} applyLabel={t.common.filter} resetLabel={t.common.reset}>
        <Field label={s.filters.search} htmlFor="q" className="[&>label]:sr-only">
          <Input id="q" name="q" type="search" icon={<Search />} placeholder={s.filters.searchPlaceholder} defaultValue={q ?? ""} />
        </Field>
        <Field label={s.filters.status} htmlFor="status" className="[&>label]:sr-only">
          <Select id="status" name="status" defaultValue={status ?? ""}>
            <option value="">{s.filters.status}</option>
            {STATES.map((x) => (
              <option key={x} value={x}>
                {t.status[x]}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={s.filters.course} htmlFor="course" className="[&>label]:sr-only">
          <Select id="course" name="course" defaultValue={courseId ?? ""}>
            <option value="">{s.filters.course}</option>
            {courses.map((c) => (
              <option key={c.id} value={c.id}>
                {c.title}
              </option>
            ))}
          </Select>
        </Field>
      </FilterForm>
      <RosterTable
        rows={rows}
        locale={locale}
        footer={<Pagination page={page} pageCount={pageCount} basePath={basePath} params={{ q, status, course: courseId }} labels={{ previous: t.common.previous, next: t.common.next, page: (n) => fmt(t.common.page, { n }) }} />}
      />
    </>
  );
}
