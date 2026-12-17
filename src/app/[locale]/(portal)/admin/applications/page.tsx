import { UserRoundCheck } from "lucide-react";
import type { Metadata } from "next";
import { Avatar } from "@/components/ui/Avatar";
import { EmptyState } from "@/components/ui/EmptyState";
import { PageHeader } from "@/components/ui/PageHeader";
import { RimCard } from "@/components/ui/RimCard";
import { DecideButtons } from "@/features/teacher-apply/DecideButtons";
import { formatDate } from "@/lib/date";
import { fmt, getDictionary } from "@/lib/i18n";
import { listApplications } from "@/server/dal/teacher-applications.dal";
import { resolveLocale } from "@/server/locale";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const locale = await resolveLocale(params);
  return { title: getDictionary(locale).teacherApply.admin.title };
}

/** Students who asked to become teachers. Admin only: the DAL checks the permission again. */
export default async function TeacherApplicationsPage({ params }: { params: Promise<{ locale: string }> }) {
  const locale = await resolveLocale(params);
  const t = getDictionary(locale);
  const a = t.teacherApply.admin;
  const rows = await listApplications();
  return (
    <>
      <PageHeader title={a.title} subtitle={a.subtitle} />
      {rows.length === 0 ? (
        <EmptyState icon={<UserRoundCheck />} title={a.empty} />
      ) : (
        <ul className="space-y-4">
          {rows.map((r) => (
            <li key={r.userId}>
              <RimCard>
                <div className="flex items-start gap-3">
                  <Avatar name={r.name} hue={r.hue} size="md" />
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold text-ink">{r.name}</p>
                    <p className="truncate text-sm text-muted">{r.email}</p>
                    <p className="mt-0.5 text-xs text-muted">{fmt(a.appliedOn, { date: formatDate(r.submittedAt, locale) })}</p>
                  </div>
                </div>
                <dl className="mt-4 space-y-3 text-sm">
                  <div>
                    <dt className="text-xs font-semibold uppercase tracking-wide text-muted">{t.teacherApply.about}</dt>
                    <dd className="mt-1 whitespace-pre-line text-ink-2">{r.about}</dd>
                  </div>
                  <div>
                    <dt className="text-xs font-semibold uppercase tracking-wide text-muted">{a.contact}</dt>
                    <dd className="mt-1 text-ink-2">{r.contact}</dd>
                  </div>
                </dl>
                <div className="mt-5">
                  <DecideButtons userId={r.userId} name={r.name} />
                </div>
              </RimCard>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
