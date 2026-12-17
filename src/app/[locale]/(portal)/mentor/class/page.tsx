import { Building2, Users } from "lucide-react";
import type { Metadata } from "next";
import { Avatar } from "@/components/ui/Avatar";
import { Badge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";
import { PageHeader, SectionTitle } from "@/components/ui/PageHeader";
import { RimCard } from "@/components/ui/RimCard";
import { fmt, getDictionary } from "@/lib/i18n";
import { getMyClass, type ClassFlag } from "@/server/dal/class.dal";
import { resolveLocale } from "@/server/locale";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const locale = await resolveLocale(params);
  return { title: getDictionary(locale).mentor.class.title };
}

const FLAG_TONE: Record<ClassFlag, "bad" | "warn"> = { lowAttendance: "bad", missingWork: "warn", lowScores: "bad", notStarted: "warn", flaggedTest: "bad" };

/** Who in the room needs the mentor's attention today: the numbers behind each student, with the worrying ones first. */
export default async function MentorClassPage({ params }: { params: Promise<{ locale: string }> }) {
  const locale = await resolveLocale(params);
  const t = getDictionary(locale);
  const c = t.mentor.class;
  const classes = await getMyClass();

  return (
    <>
      <PageHeader title={c.title} subtitle={c.subtitle} />
      {classes.length === 0 ? (
        <EmptyState icon={<Users />} title={c.empty}>
          {c.emptyHint}
        </EmptyState>
      ) : (
        <div className="space-y-10">
          {classes.map((course) => (
            <section key={course.id} aria-labelledby={`class-${course.id}`}>
              <SectionTitle title={course.title} subtitle={course.needAttention ? fmt(c.needAttention, { n: course.needAttention, total: course.students.length }) : fmt(c.allGood, { total: course.students.length })} />
              {course.hub && (
                <p className="-mt-2 mb-3 inline-flex items-center gap-1.5 text-xs font-medium text-muted">
                  <Building2 className="size-3.5" aria-hidden="true" />
                  {course.hub.name}
                </p>
              )}
              {course.students.length === 0 ? (
                <p className="text-sm text-muted">{c.noStudents}</p>
              ) : (
                <ul className="grid gap-3 lg:grid-cols-2">
                  {course.students.map((s) => (
                    <li key={s.id}>
                      <RimCard>
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex min-w-0 items-center gap-3">
                            <Avatar name={s.name} hue={s.hue} size="md" />
                            <p className="truncate font-semibold text-ink">{s.name}</p>
                          </div>
                          <div className="flex flex-wrap justify-end gap-1.5">
                            {s.flags.map((f) => (
                              <Badge key={f} tone={FLAG_TONE[f]}>
                                {c.flags[f]}
                              </Badge>
                            ))}
                          </div>
                        </div>
                        <dl className="mt-4 grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
                          <Stat label={c.stats.attendance} value={s.attendance ? `${s.attendance.rate}%` : "—"} hint={s.attendance ? `${s.attendance.present}/${s.attendance.marked}` : undefined} bad={s.flags.includes("lowAttendance")} />
                          <Stat label={c.stats.homework} value={s.homework.due ? `${s.homework.due - s.homework.missing}/${s.homework.due}` : "—"} hint={s.homework.toRedo ? fmt(c.toRedo, { n: s.homework.toRedo }) : undefined} bad={s.flags.includes("missingWork")} />
                          <Stat label={c.stats.tests} value={s.tests.avgPct === null ? "—" : `${s.tests.avgPct}%`} hint={s.tests.taken ? fmt(c.testsTaken, { n: s.tests.taken }) : undefined} bad={s.flags.includes("lowScores") || s.flags.includes("flaggedTest")} />
                          <Stat label={c.stats.lessons} value={`${s.lessonsDone}/${s.lessons}`} bad={s.flags.includes("notStarted")} />
                        </dl>
                      </RimCard>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          ))}
        </div>
      )}
    </>
  );
}

function Stat({ label, value, hint, bad }: { label: string; value: string; hint?: string; bad?: boolean }) {
  return (
    <div>
      <dt className="text-xs font-semibold uppercase tracking-wide text-muted">{label}</dt>
      <dd className={bad ? "mt-0.5 text-lg font-bold tabular-nums text-[var(--st-bad-fg)]" : "mt-0.5 text-lg font-bold tabular-nums text-ink"}>{value}</dd>
      {hint && <p className="text-xs text-muted">{hint}</p>}
    </div>
  );
}
