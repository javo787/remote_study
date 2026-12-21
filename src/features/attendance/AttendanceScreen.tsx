import { ArrowLeft } from "lucide-react";
import { notFound } from "next/navigation";
import Link from "@/components/ui/Link";
import { PageHeader } from "@/components/ui/PageHeader";
import { formatDateTime, formatTime } from "@/lib/date";
import { getDictionary } from "@/lib/i18n";
import { getAttendanceSheet } from "@/server/dal/attendance.dal";
import { SESSION_OPEN_EARLY_MIN } from "@/server/dal/session-access";
import { ForbiddenError, NotFoundError } from "@/server/errors";
import type { Locale } from "@/types";
import { SessionCheck } from "@/features/check/SessionCheck";
import { AttendanceSheet } from "./AttendanceSheet";

/** The register of one lesson. The mentor's page and the teacher's page are this same screen with a different way back. */
export async function AttendanceScreen({ sessionId, locale, backHref }: { sessionId: string; locale: Locale; backHref: string }) {
  const a = getDictionary(locale).mentor.attendance;
  const sheet = await getAttendanceSheet(sessionId).catch((error) => {
    if (error instanceof NotFoundError || error instanceof ForbiddenError) notFound();
    throw error;
  });
  return (
    <>
      <Link href={backHref} className="mb-5 inline-flex items-center gap-2 text-sm font-semibold text-muted transition hover:text-ink">
        <ArrowLeft className="size-4 flip-rtl" aria-hidden="true" />
        {a.back}
      </Link>
      <PageHeader title={sheet.session.title} subtitle={`${sheet.session.courseTitle} · ${formatDateTime(sheet.session.startsAt, locale)}`} />
      <AttendanceSheet sheet={sheet} savedAt={sheet.markedAt ? formatTime(sheet.markedAt, locale) : null} openMin={SESSION_OPEN_EARLY_MIN} />
      <SessionCheck sessionId={sessionId} locale={locale} />
    </>
  );
}
