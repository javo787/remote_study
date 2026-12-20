import { Play } from "lucide-react";
import Link from "@/components/ui/Link";
import type { ReactNode } from "react";
import { Avatar } from "@/components/ui/Avatar";
import { Badge, STATUS_TONE } from "@/components/ui/Badge";
import { ButtonLink } from "@/components/ui/Button";
import { ProgressBar } from "@/components/ui/Progress";
import { Table, TableEmpty, TableShell, TD, TH, THead, TR } from "@/components/ui/Table";
import { formatDate } from "@/lib/date";
import { fmt, getDictionary, withLocale } from "@/lib/i18n";
import type { EnrolledCourseDto } from "@/server/dal/courses.dal";
import type { Locale } from "@/types";
import { StudentCourseThumb } from "./StudentCourseThumb";

export function StudentCoursesTable({ courses, locale, footer }: { courses: EnrolledCourseDto[]; locale: Locale; footer?: ReactNode }) {
  const t = getDictionary(locale);
  const c = t.student.courses;
  const actionLabel = { completed: c.review, inProgress: c.resume, notStarted: c.start } as const;

  return (
    <TableShell footer={footer}>
      <Table>
        <THead>
          <tr>
            <TH>{c.table.course}</TH>
            <TH>{c.table.instructor}</TH>
            <TH className="min-w-48">{c.table.progress}</TH>
            <TH>{c.table.status}</TH>
            <TH>{c.table.enrolled}</TH>
            <TH>
              <span className="sr-only">{t.common.actions}</span>
            </TH>
          </tr>
        </THead>
        <tbody>
          {courses.length === 0 && <TableEmpty colSpan={6}>{c.empty}</TableEmpty>}
          {courses.map((course) => {
            const href = withLocale(locale, `/dashboard/courses/${course.id}`);
            return (
              <TR key={course.id}>
                <TD className="min-w-64">
                  <div className="flex items-center gap-3">
                    <StudentCourseThumb hue={course.hue} icon={course.categoryIcon} />
                    <div className="min-w-0">
                      <Link href={href} className="line-clamp-1 font-semibold text-ink hover:text-brand-ink">
                        {course.title}
                      </Link>
                      <p className="mt-0.5 truncate text-xs text-muted">{course.categoryName}</p>
                    </div>
                  </div>
                </TD>
                <TD>
                  <div className="flex items-center gap-2.5">
                    <Avatar src={course.instructor.avatar} name={course.instructor.name} hue={course.instructor.hue} size="sm" />
                    <span className="whitespace-nowrap text-ink">{course.instructor.name}</span>
                  </div>
                </TD>
                <TD>
                  <div className="flex items-center gap-3">
                    <ProgressBar value={course.progress} label={`${course.title}: ${course.progress}%`} className="min-w-24 flex-1" />
                    <span className="w-10 text-end text-xs font-semibold text-ink tabular-nums">{course.progress}%</span>
                  </div>
                  <p className="mt-1.5 text-xs text-muted">{fmt(c.table.lessonsOf, { done: course.lessonsDone, total: course.lessons })}</p>
                </TD>
                <TD>
                  <Badge tone={STATUS_TONE[course.state] ?? "neutral"}>{t.status[course.state]}</Badge>
                </TD>
                <TD className="whitespace-nowrap">{formatDate(course.enrolledAt, locale)}</TD>
                <TD className="text-end">
                  <ButtonLink href={href} variant="outline" size="sm">
                    <Play className="size-3.5 flip-rtl" aria-hidden="true" />
                    {actionLabel[course.state]}
                  </ButtonLink>
                </TD>
              </TR>
            );
          })}
        </tbody>
      </Table>
    </TableShell>
  );
}
