import { Archive, BookCheck, FilePen, Hourglass, Library, Plus, Search } from "lucide-react";
import { ButtonLink } from "@/components/ui/Button";
import { Field, Input, Select } from "@/components/ui/Form";
import { FilterForm } from "@/components/ui/FilterForm";
import { PageHeader } from "@/components/ui/PageHeader";
import { Pagination, paginate } from "@/components/ui/Pagination";
import { KpiStatCard } from "@/features/analytics/KpiStatCard";
import { fmt, getDictionary, withLocale } from "@/lib/i18n";
import { listCategories, listManagedCourses, type CourseFilters } from "@/server/dal/courses.dal";
import type { Locale } from "@/types";
import { ManagedCoursesTable } from "./ManagedCoursesTable";

const STATUSES = ["published", "draft", "pending", "rejected", "archived"] as const;
const PAGE_SIZE = 8;

/** Course management list shared by the instructor ("My courses") and admin ("All courses") areas. */
export async function ManagedCoursesView({
  locale,
  basePath,
  courseBaseHref,
  searchParams,
  admin = false,
  showInstructor = admin,
}: {
  locale: Locale;
  basePath: string;
  courseBaseHref: string;
  searchParams: Record<string, string | undefined>;
  admin?: boolean;
  /** A senior teacher sees his team's courses too, so he needs to see whose they are. */
  showInstructor?: boolean;
}) {
  const t = getDictionary(locale);
  const tc = t.teacher.courses;
  const copy = admin ? t.admin.courses : tc;
  const q = searchParams.q?.trim() || undefined;
  const status = STATUSES.find((s) => s === searchParams.status);
  const format = searchParams.format === "live" || searchParams.format === "recorded" ? searchParams.format : undefined;
  const order = searchParams.order === "oldest" ? "oldest" : undefined;
  const categories = await listCategories();
  const category = categories.find((c) => c.id === searchParams.category)?.id;
  const filters: CourseFilters = { q, status, category, format, order };

  const [all, filtered] = await Promise.all([listManagedCourses(), listManagedCourses(filters)]);
  const { rows, page, pageCount } = paginate(filtered, Number(searchParams.page) || 1, PAGE_SIZE);
  const count = (s: string) => all.filter((c) => c.status === s).length;

  return (
    <>
      <PageHeader
        title={copy.title}
        subtitle={copy.subtitle}
        actions={
          !admin && (
            <ButtonLink href={withLocale(locale, "/teacher/courses/new")}>
              <Plus className="size-4" aria-hidden="true" />
              {tc.add}
            </ButtonLink>
          )
        }
      />
      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiStatCard label={copy.kpi.total} value={all.length} icon={<Library />} />
        <KpiStatCard label={copy.kpi.published} value={count("published")} icon={<BookCheck />} />
        {admin ? (
          <KpiStatCard label={t.admin.courses.kpi.pending} value={count("pending")} icon={<Hourglass />} />
        ) : (
          <KpiStatCard label={tc.kpi.drafts} value={count("draft")} icon={<FilePen />} />
        )}
        <KpiStatCard label={copy.kpi.archived} value={count("archived")} icon={<Archive />} />
      </div>

      <FilterForm action={basePath} applyLabel={t.common.filter} resetLabel={t.common.reset}>
        <Field label={tc.filters.search} htmlFor="q" className="[&>label]:sr-only">
          <Input id="q" name="q" type="search" icon={<Search />} placeholder={tc.filters.searchPlaceholder} defaultValue={q ?? ""} />
        </Field>
        <Field label={tc.filters.status} htmlFor="status" className="[&>label]:sr-only">
          <Select id="status" name="status" defaultValue={status ?? ""}>
            <option value="">{tc.filters.status}</option>
            {STATUSES.map((s) => (
              <option key={s} value={s}>
                {t.status[s]}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={tc.filters.category} htmlFor="category" className="[&>label]:sr-only">
          <Select id="category" name="category" defaultValue={category ?? ""}>
            <option value="">{tc.filters.category}</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={tc.filters.type} htmlFor="format" className="[&>label]:sr-only">
          <Select id="format" name="format" defaultValue={format ?? ""}>
            <option value="">{t.format.allFormats}</option>
            <option value="live">{t.format.live}</option>
            <option value="recorded">{t.format.recorded}</option>
          </Select>
        </Field>
        <Field label={tc.filters.order} htmlFor="order" className="[&>label]:sr-only">
          <Select id="order" name="order" defaultValue={order ?? ""}>
            <option value="">{t.common.newestFirst}</option>
            <option value="oldest">{t.common.oldestFirst}</option>
          </Select>
        </Field>
      </FilterForm>

      <ManagedCoursesTable
        courses={rows}
        locale={locale}
        showInstructor={showInstructor}
        baseHref={courseBaseHref}
        footer={
          <Pagination
            page={page}
            pageCount={pageCount}
            basePath={basePath}
            params={{ q, status, category, format, order }}
            labels={{ previous: t.common.previous, next: t.common.next, page: (n) => fmt(t.common.page, { n }) }}
          />
        }
      />
    </>
  );
}
