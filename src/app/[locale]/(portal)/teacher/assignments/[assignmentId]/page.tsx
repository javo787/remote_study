import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Avatar } from "@/components/ui/Avatar";
import Link from "@/components/ui/Link";
import { PageHeader } from "@/components/ui/PageHeader";
import { RimCard } from "@/components/ui/RimCard";
import { ReviewForm } from "@/features/homework/ReviewForm";
import { WorkBadge } from "@/features/homework/WorkBadge";
import { WorkPhotos } from "@/features/homework/WorkPhotos";
import { formatDateTime } from "@/lib/date";
import { fmt, getDictionary, withLocale } from "@/lib/i18n";
import { getAssignmentReview, type AssignmentReview } from "@/server/dal/homework.dal";
import { ForbiddenError, NotFoundError } from "@/server/errors";
import { resolveLocale } from "@/server/locale";

async function load(id: string): Promise<AssignmentReview> {
  try {
    return await getAssignmentReview(id);
  } catch (error) {
    if (error instanceof NotFoundError || error instanceof ForbiddenError) notFound();
    throw error;
  }
}

export async function generateMetadata({ params }: { params: Promise<{ locale: string; assignmentId: string }> }): Promise<Metadata> {
  const { assignmentId } = await params;
  return { title: (await load(assignmentId).catch(() => null))?.title };
}

/** Every student of the course with what they handed in; grade it or send it back with a comment. */
export default async function ReviewAssignmentPage({ params }: { params: Promise<{ locale: string; assignmentId: string }> }) {
  const { assignmentId } = await params;
  const locale = await resolveLocale(params);
  const h = getDictionary(locale).homework;
  const r = h.review;
  const a = await load(assignmentId);
  const toReview = a.rows.filter((x) => x.status === "submitted").length;

  return (
    <>
      <Link href={withLocale(locale, "/teacher/assignments")} className="mb-5 inline-flex items-center gap-2 text-sm font-semibold text-muted transition hover:text-ink">
        <ArrowLeft className="size-4 flip-rtl" aria-hidden="true" />
        {r.back}
      </Link>
      <PageHeader title={a.title} subtitle={`${a.courseTitle} · ${fmt(h.due, { date: formatDateTime(a.dueAt, locale) })} · ${fmt(h.outOf, { n: a.maxScore })}`} />
      <p className="mb-4 text-sm font-semibold text-ink">{fmt(r.summary, { review: toReview, total: a.rows.length })}</p>
      <ul className="space-y-4">
        {a.rows.map((x) => (
          <li key={x.studentId}>
            <RimCard>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex min-w-0 items-center gap-3">
                  <Avatar name={x.name} hue={x.hue} size="md" />
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-ink">{x.name}</p>
                    {x.submittedAt && <p className="text-xs text-muted">{fmt(r.submittedAt, { date: formatDateTime(x.submittedAt, locale) })}</p>}
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  {x.score !== undefined && <span className="text-sm font-semibold tabular-nums text-ink">{fmt(h.points, { score: x.score, max: a.maxScore })}</span>}
                  <WorkBadge status={x.status} late={x.late} locale={locale} />
                </div>
              </div>
              {x.submittedAt ? (
                <div className="mt-4 space-y-4">
                  {x.answer && (
                    <div>
                      <p className="text-xs font-semibold uppercase tracking-wide text-muted">{r.answer}</p>
                      <p className="mt-1 whitespace-pre-line text-sm text-ink-2">{x.answer}</p>
                    </div>
                  )}
                  {x.images.length > 0 && (
                    <div>
                      <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-muted">{r.photos}</p>
                      <WorkPhotos images={x.images} locale={locale} />
                    </div>
                  )}
                  {x.link && (
                    <div>
                      <p className="text-xs font-semibold uppercase tracking-wide text-muted">{r.link}</p>
                      <a href={x.link} target="_blank" rel="noopener noreferrer nofollow" className="mt-1 block break-all text-sm font-medium text-brand-ink hover:underline">
                        {x.link}
                      </a>
                    </div>
                  )}
                  {x.status === "returned" ? <p className="text-sm text-muted">{r.waitingRedo}</p> : <ReviewForm assignmentId={a.id} studentId={x.studentId} maxScore={a.maxScore} score={x.score} feedback={x.feedback} />}
                </div>
              ) : (
                <p className="mt-3 text-sm text-muted">{r.noWork}</p>
              )}
            </RimCard>
          </li>
        ))}
      </ul>
    </>
  );
}
