import { ListChecks } from "lucide-react";
import type { Metadata } from "next";
import { Avatar } from "@/components/ui/Avatar";
import { Badge, type Tone } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";
import { PageHeader, SectionTitle } from "@/components/ui/PageHeader";
import { RimCard } from "@/components/ui/RimCard";
import { fmt, getDictionary } from "@/lib/i18n";
import { listMastery, type BehindStudent } from "@/server/dal/tests.dal";
import { resolveLocale } from "@/server/locale";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  return { title: getDictionary(await resolveLocale(params)).mentor.mastery.title };
}

const TONE: Record<BehindStudent["state"], Tone> = { below: "bad", waiting: "warn", inProgress: "info", notStarted: "neutral" };

/**
 * After the lesson: who in the room has not reached the pass mark of each open test. The list is the work of the
 * mentor: those below the mark first, then those who have not tried yet.
 */
export default async function MasteryPage({ params }: { params: Promise<{ locale: string }> }) {
  const locale = await resolveLocale(params);
  const m = getDictionary(locale).mentor.mastery;
  const courses = await listMastery();

  if (courses.length === 0) {
    return (
      <>
        <PageHeader title={m.title} subtitle={m.subtitle} />
        <RimCard>
          <EmptyState icon={<ListChecks />} title={m.empty}>{m.emptyHint}</EmptyState>
        </RimCard>
      </>
    );
  }

  return (
    <>
      <PageHeader title={m.title} subtitle={m.subtitle} />
      <div className="space-y-8">
        {courses.map((course) => (
          <section key={course.id} aria-labelledby={`course-${course.id}`}>
            <div id={`course-${course.id}`}>
              <SectionTitle title={course.title} />
            </div>
            <ul className="grid gap-4 lg:grid-cols-2">
              {course.tests.map((test) => (
                <RimCard as="li" key={test.id} className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h3 className="break-words font-semibold text-ink">{test.title}</h3>
                      <p className="text-[13px] text-muted">{fmt(m.passMark, { n: test.passingPercent })}</p>
                    </div>
                    <Badge tone={test.behind.length ? "warn" : "ok"} dot>
                      {test.behind.length ? fmt(m.count, { n: test.mastered, total: test.total }) : m.allDone}
                    </Badge>
                  </div>
                  {test.behind.length > 0 && (
                    <ul className="divide-y divide-line">
                      {test.behind.map((student) => (
                        <li key={student.studentId} className="flex items-center gap-3 py-2.5">
                          <Avatar name={student.name} hue={student.hue} size="sm" />
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-medium text-ink">{student.name}</p>
                            <p className="text-xs text-muted">
                              {[student.attempts ? fmt(m.attempts, { n: student.attempts }) : null, student.best !== null ? fmt(m.best, { n: student.best }) : null].filter(Boolean).join(" · ")}
                            </p>
                          </div>
                          <Badge tone={TONE[student.state]}>{m.state[student.state]}</Badge>
                        </li>
                      ))}
                    </ul>
                  )}
                </RimCard>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </>
  );
}
