import { ChevronDown, Eye, Users } from "lucide-react";
import Link from "@/components/ui/Link";
import { Avatar } from "@/components/ui/Avatar";
import { Badge, STATUS_TONE } from "@/components/ui/Badge";
import { CategoryIcon } from "@/components/ui/CategoryIcon";
import { Dropdown, dropdownItemClass } from "@/components/ui/Dropdown";
import { Table, TableEmpty, TableShell, TD, TH, THead, TR } from "@/components/ui/Table";
import { formatCurrency, formatNumber } from "@/lib/date";
import { getDictionary, splitLocale, withLocale } from "@/lib/i18n";
import type { ManagedCourseDto } from "@/server/dal/courses.dal";
import type { CourseDto } from "@/server/dal/dto";
import { arePaymentsEnabled } from "@/server/dal/settings.dal";
import type { Locale } from "@/types";

/** Small generated cover used in tables and lists (same gradient as CourseCover). */
export function CourseThumb({ course }: { course: Pick<CourseDto, "hue" | "categoryIcon"> }) {
  return (
    <span
      aria-hidden="true"
      className="inline-flex size-10 shrink-0 items-center justify-center rounded-xl text-white ring-1 ring-black/5"
      style={{ background: `linear-gradient(135deg, hsl(${course.hue} 88% 62%) 0%, hsl(${(course.hue + 38) % 360} 82% 48%) 100%)` }}
    >
      <CategoryIcon icon={course.categoryIcon} className="size-5" strokeWidth={1.75} />
    </span>
  );
}

/**
 * Courses table shared by the instructor and admin areas.
 * `baseHref` may be given with or without the locale prefix; each row links to `${baseHref}/${course.id}`.
 */
export async function ManagedCoursesTable({
  courses,
  locale,
  showInstructor,
  baseHref,
  showStudents = !showInstructor,
  footer,
}: {
  courses: ManagedCourseDto[];
  locale: Locale;
  showInstructor?: boolean;
  baseHref: string;
  /** Adds a "Students" entry to the row menu (needs `${baseHref}/:id/students` to exist). */
  showStudents?: boolean;
  footer?: React.ReactNode;
}) {
  const t = getDictionary(locale);
  const base = splitLocale(baseHref).locale ? baseHref : withLocale(locale, baseHref);
  const showPrice = await arePaymentsEnabled();
  const cols = (showInstructor ? 7 : 6) - (showPrice ? 0 : 1);
  const tt = t.teacher.courses.table;

  return (
    <TableShell footer={footer}>
      <Table>
        <THead>
          <tr>
            <TH>{tt.course}</TH>
            {showInstructor && <TH>{tt.instructor}</TH>}
            <TH>{tt.status}</TH>
            <TH className="text-center">{tt.lessons}</TH>
            <TH className="text-center">{tt.students}</TH>
            {showPrice && <TH className="text-end">{tt.price}</TH>}
            <TH className="text-end">{tt.actions}</TH>
          </tr>
        </THead>
        <tbody>
          {courses.length === 0 && <TableEmpty colSpan={cols}>{t.teacher.courses.empty}</TableEmpty>}
          {courses.map((c) => (
            <TR key={c.id}>
              <TD>
                <div className="flex min-w-0 items-center gap-3">
                  <CourseThumb course={c} />
                  <div className="min-w-0">
                    <Link href={`${base}/${c.id}`} className="line-clamp-1 font-semibold text-ink hover:text-brand-ink">
                      {c.title}
                    </Link>
                    <p className="truncate text-xs text-muted">
                      {c.categoryName} · {c.format === "live" ? t.format.live : t.format.recorded}
                      {c.resale && <span className="ms-2 rounded bg-brand-dim px-1.5 py-0.5 text-[10px] font-semibold text-brand-ink">{t.senior.resale.badge}</span>}
                    </p>
                  </div>
                </div>
              </TD>
              {showInstructor && (
                <TD>
                  <div className="flex items-center gap-2.5">
                    <Avatar src={c.instructor.avatar} name={c.instructor.name} hue={c.instructor.hue} size="sm" />
                    <span className="whitespace-nowrap font-medium text-ink">{c.instructor.name}</span>
                  </div>
                </TD>
              )}
              <TD>
                <Badge tone={STATUS_TONE[c.status] ?? "neutral"} dot>
                  {t.status[c.status]}
                </Badge>
              </TD>
              <TD className="text-center tabular-nums">{c.lessons}</TD>
              <TD className="text-center tabular-nums">{formatNumber(Math.max(c.studentsCount, c.enrolledCount), locale)}</TD>
              {showPrice && <TD className="whitespace-nowrap text-end font-semibold tabular-nums text-ink">{c.priceHidden ? "—" : c.price === 0 ? t.common.free : formatCurrency(c.price, locale)}</TD>}
              <TD className="text-end">
                <Dropdown
                  label={`${t.common.actions}: ${c.title}`}
                  trigger={
                    <>
                      {t.common.actions}
                      <ChevronDown className="size-3.5" aria-hidden="true" />
                    </>
                  }
                  triggerClassName="inline-flex h-9 items-center gap-1.5 rounded-xl bg-control px-3 text-[13px] font-semibold text-ink-2 ring-1 ring-inset ring-line transition hover:bg-raised hover:text-ink"
                >
                  <Link role="menuitem" href={`${base}/${c.id}`} className={dropdownItemClass}>
                    <Eye aria-hidden="true" />
                    {t.teacher.courses.manage}
                  </Link>
                  {showStudents && (
                    <Link role="menuitem" href={`${base}/${c.id}/students`} className={dropdownItemClass}>
                      <Users aria-hidden="true" />
                      {t.teacher.courses.viewStudents}
                    </Link>
                  )}
                </Dropdown>
              </TD>
            </TR>
          ))}
        </tbody>
      </Table>
    </TableShell>
  );
}
