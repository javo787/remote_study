import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/PageHeader";
import { ApprovalQueue } from "@/features/courses/ApprovalQueue";
import { getDictionary } from "@/lib/i18n";
import { listApprovalQueue } from "@/server/dal/courses.dal";
import { resolveLocale } from "@/server/locale";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const locale = await resolveLocale(params);
  return { title: getDictionary(locale).admin.approvals.title };
}

export default async function ApprovalsPage({ params }: { params: Promise<{ locale: string }> }) {
  const locale = await resolveLocale(params);
  const t = getDictionary(locale);
  const items = await listApprovalQueue();
  return (
    <>
      <PageHeader title={t.admin.approvals.title} subtitle={t.admin.approvals.subtitle} />
      <ApprovalQueue items={items} locale={locale} />
    </>
  );
}
