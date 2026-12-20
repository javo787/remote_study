import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Alert } from "@/components/ui/Alert";
import Link from "@/components/ui/Link";
import { PageHeader } from "@/components/ui/PageHeader";
import { RimCard } from "@/components/ui/RimCard";
import { SubmitWorkForm } from "@/features/homework/SubmitWorkForm";
import { WorkPhotos } from "@/features/homework/WorkPhotos";
import { WorkBadge } from "@/features/homework/WorkBadge";
import { formatDateTime } from "@/lib/date";
import { fmt, getDictionary, withLocale } from "@/lib/i18n";
import { requireRole } from "@/server/auth";
import { getMyAssignment, type MyAssignmentDetail } from "@/server/dal/homework.dal";
import { ForbiddenError, NotFoundError } from "@/server/errors";
import { resolveLocale } from "@/server/locale";

async function load(id: string): Promise<MyAssignmentDetail> {
  try {
    return await getMyAssignment(id);
  } catch (error) {
    if (error instanceof NotFoundError || error instanceof ForbiddenError) notFound();
    throw error;
  }
}

export async function generateMetadata({ params }: { params: Promise<{ locale: string; assignmentId: string }> }): Promise<Metadata> {
  const { assignmentId } = await params;
  return { title: (await load(assignmentId).catch(() => null))?.title };
}

export default async function StudentAssignmentPage({ params }: { params: Promise<{ locale: string; assignmentId: string }> }) {
  const { assignmentId } = await params;
  const locale = await resolveLocale(params);
  await requireRole(["student"], locale);
  const h = getDictionary(locale).homework;
  const a = await load(assignmentId);

  return (
    <>
      <Link href={withLocale(locale, "/dashboard/assignments")} className="mb-5 inline-flex items-center gap-2 text-sm font-semibold text-muted transition hover:text-ink">
        <ArrowLeft className="size-4 flip-rtl" aria-hidden="true" />
        {h.back}
      </Link>
      <PageHeader title={a.title} subtitle={a.courseTitle} />
      <div className="max-w-2xl space-y-6">
        <RimCard>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <WorkBadge status={a.status} late={a.late} locale={locale} />
            {a.score !== undefined && <span className="text-lg font-bold tabular-nums text-ink">{fmt(h.points, { score: a.score, max: a.maxScore })}</span>}
          </div>
          <p className="mt-3 text-sm text-ink-2">{fmt(h.due, { date: formatDateTime(a.dueAt, locale) })}</p>
          <p className="text-sm text-muted">{fmt(h.outOf, { n: a.maxScore })}</p>
        </RimCard>

        {a.feedback && (
          <Alert tone={a.status === "returned" ? "bad" : "info"}>
            <p className="font-semibold">{h.teacherComment}</p>
            <p className="mt-0.5 whitespace-pre-line font-normal">{a.feedback}</p>
            {a.status === "returned" && <p className="mt-1 font-semibold">{h.sentBackNote}</p>}
          </Alert>
        )}
        {a.status === "graded" && <Alert tone="ok">{h.gradedNote}</Alert>}
        {a.closed && a.status !== "graded" && <Alert tone="info">{h.closedNote}</Alert>}

        {a.canSubmit ? (
          <RimCard>
            <p className="mb-4 font-semibold text-ink">{h.yourWork}</p>
            <SubmitWorkForm assignmentId={a.id} answer={a.answer} link={a.link} images={a.images} again={a.submittedAt !== undefined} />
          </RimCard>
        ) : (
          (a.answer || a.link || a.images.length > 0) && (
            <RimCard>
              <p className="mb-2 font-semibold text-ink">{h.yourWork}</p>
              {a.answer && <p className="whitespace-pre-line text-sm text-ink-2">{a.answer}</p>}
              <div className={a.answer ? "mt-3" : undefined}>
                <WorkPhotos images={a.images} locale={locale} />
              </div>
              {a.link && (
                <a href={a.link} target="_blank" rel="noopener noreferrer nofollow" className="mt-2 block break-all text-sm font-medium text-brand-ink hover:underline">
                  {a.link}
                </a>
              )}
            </RimCard>
          )
        )}
      </div>
    </>
  );
}
