import { Video } from "lucide-react";
import type { Metadata } from "next";
import { Alert } from "@/components/ui/Alert";
import { EmptyState } from "@/components/ui/EmptyState";
import { PageHeader, SectionTitle } from "@/components/ui/PageHeader";
import { BroadcastCard } from "@/features/mentor/BroadcastCard";
import { dayKey, formatDateTime, formatTime, todayKey } from "@/lib/date";
import { getDictionary } from "@/lib/i18n";
import { BROADCAST_EARLY_MIN, BROADCAST_LATE_MIN, listBroadcasts } from "@/server/dal/broadcast.dal";
import { resolveLocale } from "@/server/locale";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const locale = await resolveLocale(params);
  return { title: getDictionary(locale).mentor.title };
}

export default async function MentorPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ notice?: string }> }) {
  const locale = await resolveLocale(params);
  const { notice } = await searchParams;
  const t = getDictionary(locale);
  const m = t.mentor;
  const items = await listBroadcasts();
  const today = todayKey();
  const todays = items.filter((s) => dayKey(new Date(s.startsAt)) <= today);
  const later = items.filter((s) => dayKey(new Date(s.startsAt)) > today);
  const serverNow = Date.now();
  const noticeText = notice && notice in m.notices ? m.notices[notice as keyof typeof m.notices] : null;

  const list = (rows: typeof items) => (
    <ul className="grid gap-4">
      {rows.map((s) => (
        <li key={s.id}>
          <BroadcastCard
            s={s}
            texts={{
              when: formatDateTime(s.startsAt, locale),
              opensAt: formatTime(Date.parse(s.startsAt) - BROADCAST_EARLY_MIN * 60_000, locale),
              startedAt: s.startedAt ? formatTime(s.startedAt, locale) : null,
            }}
            serverNow={serverNow} earlyMin={BROADCAST_EARLY_MIN} lateMin={BROADCAST_LATE_MIN} />
        </li>
      ))}
    </ul>
  );

  return (
    <>
      <PageHeader title={m.title} subtitle={m.subtitle} />
      {noticeText && (
        <div className="mb-6">
          <Alert tone="bad">{noticeText}</Alert>
        </div>
      )}
      {items.length === 0 ? (
        <EmptyState icon={<Video />} title={m.empty}>
          {m.emptyHint}
        </EmptyState>
      ) : (
        <div className="space-y-8">
          {todays.length > 0 && (
            <section>
              <SectionTitle title={m.today} />
              {list(todays)}
            </section>
          )}
          {later.length > 0 && (
            <section>
              <SectionTitle title={m.later} />
              {list(later)}
            </section>
          )}
        </div>
      )}
    </>
  );
}
