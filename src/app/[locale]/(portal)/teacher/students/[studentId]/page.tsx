import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Avatar } from "@/components/ui/Avatar";
import { Badge, type Tone } from "@/components/ui/Badge";
import Link from "@/components/ui/Link";
import { PageHeader } from "@/components/ui/PageHeader";
import { ProgressBar } from "@/components/ui/Progress";
import { RimCard } from "@/components/ui/RimCard";
import { WorkBadge } from "@/features/homework/WorkBadge";
import { formatDate, formatRelative } from "@/lib/date";
import { fmt, getDictionary, withLocale } from "@/lib/i18n";
import { getStudentProfile, type StudentProfileDto } from "@/server/dal/student-profile.dal";
import { ForbiddenError, NotFoundError } from "@/server/errors";
import { resolveLocale } from "@/server/locale";

async function load(id: string): Promise<StudentProfileDto> {
  try {
    return await getStudentProfile(id);
  } catch (error) {
    if (error instanceof NotFoundError || error instanceof ForbiddenError) notFound();
    throw error;
  }
}

export async function generateMetadata({ params }: { params: Promise<{ locale: string; studentId: string }> }): Promise<Metadata> {
  const { studentId } = await params;
  return { title: (await load(studentId).catch(() => null))?.student.name };
}

const FLAG_TONE = { lowAttendance: "bad", missingWork: "warn", lowScores: "bad", notStarted: "warn", flaggedTest: "bad" } as const;
const MARK_TONE: Record<string, Tone> = { present: "ok", late: "warn", excused: "info", absent: "bad" };

/** One student across the teacher's courses: progress, attendance with the mentor's notes, homework, tests. */
export default async function StudentProfilePage({ params }: { params: Promise<{ locale: string; studentId: string }> }) {
  const { studentId } = await params;
  const locale = await resolveLocale(params);
  const t = getDictionary(locale);
  const p = t.studentProfile;
  const data = await load(studentId);
  const { student } = data;

  return (
    <>
      <Link href={withLocale(locale, "/teacher/students")} className="mb-5 inline-flex items-center gap-2 text-sm font-semibold text-muted transition hover:text-ink">
        <ArrowLeft className="size-4 flip-rtl" aria-hidden="true" />
        {p.back}
      </Link>
      <PageHeader
        title={student.name}
        subtitle={[student.email, fmt(p.coursesN, { n: data.courses.length })].filter(Boolean).join(" · ")}
        actions={<Avatar src={student.avatar} name={student.name} hue={student.hue} size="lg" />}
      />

      <div className="space-y-8">
        {data.courses.map((c) => {
          const handedIn = c.homework.filter((h) => h.status === "submitted" || h.status === "graded" || h.status === "returned").length;
          const scored = c.tests.flatMap((x) => (x.percent === null ? [] : [x.percent]));
          const testAvg = scored.length ? Math.round(scored.reduce((a, b) => a + b, 0) / scored.length) : null;
          const progress = c.lessons ? Math.round((c.lessonsDone / c.lessons) * 100) : 0;
          return (
            <section key={c.id} aria-labelledby={`c-${c.id}`}>
              <RimCard>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h2 id={`c-${c.id}`} className="text-lg font-bold text-ink">
                      {c.title}
                    </h2>
                    <p className="text-xs text-muted">
                      {[c.hub, fmt(p.enrolledOn, { date: formatDate(c.enrolledAt, locale) }), c.lastLessonAt ? fmt(p.lastLesson, { when: formatRelative(c.lastLessonAt, locale) }) : p.neverStudied].filter(Boolean).join(" · ")}
                    </p>
                  </div>
                  <div className="flex flex-wrap justify-end gap-1.5">
                    {c.flags.map((f) => (
                      <Badge key={f} tone={FLAG_TONE[f]}>
                        {t.mentor.class.flags[f]}
                      </Badge>
                    ))}
                  </div>
                </div>

                <dl className="mt-5 grid grid-cols-2 gap-4 sm:grid-cols-4">
                  <div>
                    <dt className="text-xs font-semibold uppercase tracking-wide text-muted">{p.stats.lessons}</dt>
                    <dd className="mt-0.5 text-lg font-bold tabular-nums text-ink">
                      {c.lessonsDone}/{c.lessons}
                    </dd>
                    <ProgressBar value={progress} label={p.stats.lessons} className="mt-1.5" />
                  </div>
                  <div>
                    <dt className="text-xs font-semibold uppercase tracking-wide text-muted">{p.stats.attendance}</dt>
                    <dd className={c.flags.includes("lowAttendance") ? "mt-0.5 text-lg font-bold tabular-nums text-[var(--st-bad-fg)]" : "mt-0.5 text-lg font-bold tabular-nums text-ink"}>{c.attendance && c.attendance.marked ? `${c.attendance.rate}%` : "—"}</dd>
                    {c.attendance && <p className="text-xs text-muted">{fmt(p.attendanceOf, { present: c.attendance.present, marked: c.attendance.marked })}</p>}
                  </div>
                  <div>
                    <dt className="text-xs font-semibold uppercase tracking-wide text-muted">{p.stats.homework}</dt>
                    <dd className={c.flags.includes("missingWork") ? "mt-0.5 text-lg font-bold tabular-nums text-[var(--st-bad-fg)]" : "mt-0.5 text-lg font-bold tabular-nums text-ink"}>{c.homework.length ? `${handedIn}/${c.homework.length}` : "—"}</dd>
                  </div>
                  <div>
                    <dt className="text-xs font-semibold uppercase tracking-wide text-muted">{p.stats.tests}</dt>
                    <dd className={c.flags.includes("lowScores") ? "mt-0.5 text-lg font-bold tabular-nums text-[var(--st-bad-fg)]" : "mt-0.5 text-lg font-bold tabular-nums text-ink"}>{testAvg === null ? "—" : `${testAvg}%`}</dd>
                  </div>
                </dl>

                <div className="mt-6 grid gap-6 lg:grid-cols-2">
                  <div>
                    <h3 className="text-sm font-semibold text-ink">{p.recent}</h3>
                    {c.recent.length === 0 ? (
                      <p className="mt-2 text-sm text-muted">{p.noMarks}</p>
                    ) : (
                      <ul className="mt-2 space-y-2">
                        {c.recent.map((r) => (
                          <li key={r.sessionId} className="rounded-xl bg-raised px-3 py-2">
                            <div className="flex items-center justify-between gap-2">
                              <span className="min-w-0 truncate text-sm text-ink">
                                {r.title} <span className="text-xs text-muted">· {formatDate(r.startsAt, locale)}</span>
                              </span>
                              <Badge tone={MARK_TONE[r.status]} dot>
                                {t.mentor.attendance[r.status]}
                              </Badge>
                            </div>
                            {r.remark && (
                              <p className="mt-1 text-xs text-muted">
                                <span className="font-semibold">{p.mentorNote}:</span> {r.remark}
                              </p>
                            )}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>

                  <div>
                    <h3 className="text-sm font-semibold text-ink">{p.homework}</h3>
                    {c.homework.length === 0 ? (
                      <p className="mt-2 text-sm text-muted">{p.noHomework}</p>
                    ) : (
                      <ul className="mt-2 space-y-2">
                        {c.homework.map((h) => (
                          <li key={h.id}>
                            <Link href={withLocale(locale, `/teacher/assignments/${h.id}`)} className="flex items-center justify-between gap-2 rounded-xl bg-raised px-3 py-2 transition hover:ring-2 hover:ring-brand/40">
                              <span className="min-w-0 truncate text-sm text-ink">
                                {h.title} <span className="text-xs text-muted">· {fmt(t.homework.due, { date: formatDate(h.dueAt, locale) })}</span>
                              </span>
                              <span className="flex shrink-0 items-center gap-2">
                                {h.score !== undefined && <span className="text-sm font-semibold tabular-nums text-ink">{fmt(t.homework.points, { score: h.score, max: h.maxScore })}</span>}
                                <WorkBadge status={h.status} late={h.late} locale={locale} />
                              </span>
                            </Link>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>

                <div className="mt-6">
                  <h3 className="text-sm font-semibold text-ink">{p.tests}</h3>
                  {c.tests.length === 0 ? (
                    <p className="mt-2 text-sm text-muted">{p.noTests}</p>
                  ) : (
                    <ul className="mt-2 grid gap-2 sm:grid-cols-2">
                      {c.tests.map((x) => (
                        <li key={x.attemptId}>
                          <Link href={withLocale(locale, `/teacher/tests/${x.id}/attempts/${x.attemptId}`)} className="flex items-center justify-between gap-2 rounded-xl bg-raised px-3 py-2 transition hover:ring-2 hover:ring-brand/40">
                            <span className="min-w-0 truncate text-sm text-ink">
                              {x.title} {x.finishedAt && <span className="text-xs text-muted">· {formatDate(x.finishedAt, locale)}</span>}
                            </span>
                            <span className="flex shrink-0 items-center gap-2">
                              {x.flagged && <Badge tone="bad">{t.mentor.class.flags.flaggedTest}</Badge>}
                              {x.pending && <Badge tone="warn">{p.awaitingGrade}</Badge>}
                              <span className="text-sm font-semibold tabular-nums text-ink">{x.percent === null ? "—" : `${x.percent}%`}</span>
                            </span>
                          </Link>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </RimCard>
            </section>
          );
        })}
      </div>
    </>
  );
}
