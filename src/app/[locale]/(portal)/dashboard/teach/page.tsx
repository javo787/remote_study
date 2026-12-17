import { Clock, GraduationCap } from "lucide-react";
import type { Metadata } from "next";
import { Alert } from "@/components/ui/Alert";
import { PageHeader } from "@/components/ui/PageHeader";
import { RimCard } from "@/components/ui/RimCard";
import { ApplyForm } from "@/features/teacher-apply/ApplyForm";
import { formatDate } from "@/lib/date";
import { fmt, getDictionary } from "@/lib/i18n";
import { requireRole } from "@/server/auth";
import { getMyApplication } from "@/server/dal/teacher-applications.dal";
import { resolveLocale } from "@/server/locale";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const locale = await resolveLocale(params);
  return { title: getDictionary(locale).teacherApply.title };
}

/** Where a student asks to become a teacher. Teachers, mentors and admins are sent to their own home. */
export default async function BecomeTeacherPage({ params }: { params: Promise<{ locale: string }> }) {
  const locale = await resolveLocale(params);
  await requireRole(["student"], locale);
  const a = getDictionary(locale).teacherApply;
  const app = await getMyApplication();
  const canApply = app.status === "none" || (app.status === "rejected" && Date.now() >= Date.parse(app.canReapplyAt));

  return (
    <>
      <PageHeader title={a.title} subtitle={a.subtitle} />
      <div className="max-w-2xl space-y-6">
        {app.status === "pending" && (
          <RimCard>
            <div className="flex items-start gap-3">
              <span className="inline-flex size-11 shrink-0 items-center justify-center rounded-full bg-brand-dim text-brand">
                <Clock className="size-5" aria-hidden="true" />
              </span>
              <div>
                <p className="font-semibold text-ink">{a.pendingTitle}</p>
                <p className="mt-0.5 text-sm text-muted">{a.pendingBody}</p>
                <p className="mt-2 text-xs text-muted">{fmt(a.sentOn, { date: formatDate(app.submittedAt, locale) })}</p>
              </div>
            </div>
          </RimCard>
        )}
        {app.status === "rejected" && (
          <Alert tone="bad">
            <p className="font-semibold">{a.rejectedTitle}</p>
            {app.note && (
              <p className="mt-0.5 font-normal">
                {a.reason}: {app.note}
              </p>
            )}
            {!canApply && <p className="mt-0.5 font-normal">{fmt(a.reapplyAfter, { date: formatDate(app.canReapplyAt, locale) })}</p>}
          </Alert>
        )}
        {canApply && (
          <RimCard>
            <div className="mb-5 flex items-center gap-3">
              <span className="inline-flex size-11 shrink-0 items-center justify-center rounded-full bg-brand-dim text-brand">
                <GraduationCap className="size-5" aria-hidden="true" />
              </span>
              <p className="text-sm text-muted">{a.howItWorks}</p>
            </div>
            <ApplyForm />
          </RimCard>
        )}
      </div>
    </>
  );
}
