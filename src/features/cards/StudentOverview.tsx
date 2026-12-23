import { Flame, Layers } from "lucide-react";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { buttonClass, ButtonLink } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { PageHeader, SectionTitle } from "@/components/ui/PageHeader";
import { ProgressBar, ProgressRing } from "@/components/ui/Progress";
import { RimCard } from "@/components/ui/RimCard";
import { fmt, getDictionary, withLocale } from "@/lib/i18n";
import { formatInterval } from "@/lib/srs/format";
import { totalOf } from "@/lib/srs/tally";
import { getStudyOverview } from "@/server/dal/study.dal";
import type { Locale } from "@/types";
import { PrepareOffline } from "./PrepareOffline";
import { KindCounts } from "./StudyParts";
import { WeekStrip } from "./WeekStrip";

/**
 * The student's cards at a glance: the streak, today's goal, what is left and the decks. The study screen itself is a
 * separate static page, so the links to it are plain addresses: a full page load is what lets the service worker keep it.
 */
export async function StudentOverview({ locale }: { locale: Locale }) {
  const t = getDictionary(locale).cards;
  const s = t.student;
  const overview = await getStudyOverview();
  const now = Date.now();

  const study = (deckId?: string) => `${withLocale(locale, "/study")}${deckId ? `?deck=${encodeURIComponent(deckId)}` : ""}`;
  const left = totalOf(overview.left);
  const hasDecks = overview.decks.length > 0;

  const start =
    hasDecks && left > 0 ? (
      <a href={study()} className={buttonClass({ size: "lg" })}>
        {overview.answersToday > 0 ? s.continue : s.start}
      </a>
    ) : undefined;

  return (
    <>
      <PageHeader title={t.title} subtitle={s.subtitle} actions={start} />

      {!overview.enrolled ? (
        <RimCard>
          <EmptyState icon={<Layers />} title={s.notEnrolled.title} action={<ButtonLink href={withLocale(locale, "/courses")}>{s.notEnrolled.action}</ButtonLink>}>
            {s.notEnrolled.body}
          </EmptyState>
        </RimCard>
      ) : !hasDecks ? (
        <RimCard>
          <EmptyState icon={<Layers />} title={s.noDecks.title}>
            {s.noDecks.body}
          </EmptyState>
        </RimCard>
      ) : (
        <>
          {left === 0 && (
            <Alert tone="ok" className="mb-5">
              {s.allDone}
            </Alert>
          )}

          <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <RimCard className="flex flex-col items-center text-center">
              <Flame className={overview.streak.days > 0 ? "size-8 text-brand" : "size-8 text-muted"} aria-hidden="true" />
              <p className="mt-2 text-4xl font-semibold tabular-nums text-ink">{overview.streak.days}</p>
              <p className="mt-1 text-sm font-medium text-muted">{s.daysInARow}</p>
              {overview.streak.todayCounts && (
                <Badge tone="ok" className="mt-3">
                  {s.today}: {s.counted}
                </Badge>
              )}
            </RimCard>

            <RimCard className="flex flex-col items-center text-center">
              <ProgressRing value={(overview.answersToday / overview.goal) * 100} size={96} stroke={9}>
                <span className="text-xl font-semibold tabular-nums text-ink">{overview.answersToday}</span>
                <span className="text-[11px] font-medium text-muted">/ {overview.goal}</span>
              </ProgressRing>
              <p className="mt-2 text-sm font-medium text-ink">{s.today}</p>
              <p className="mt-0.5 text-xs text-muted">{s.todayCaption}</p>
            </RimCard>

            <RimCard className="flex flex-col items-center text-center">
              <p className="text-4xl font-semibold tabular-nums text-ink">{left}</p>
              <p className="mt-1 text-sm font-medium text-muted">{s.leftToday}</p>
              <div className="mt-3">
                <KindCounts counts={overview.left} />
              </div>
            </RimCard>

            <RimCard className="flex flex-col items-center text-center">
              <p className="text-4xl font-semibold tabular-nums text-ink">{overview.mastered}</p>
              <p className="mt-1 text-sm font-medium text-muted">{s.mastered}</p>
              <p className="mt-3 text-xs text-muted tabular-nums">
                {overview.mastered} / {overview.cards}
              </p>
            </RimCard>
          </div>

          <RimCard className="mb-8 flex flex-wrap items-center justify-between gap-x-8 gap-y-4">
            <div>
              <h2 className="text-base font-semibold text-ink">{s.week}</h2>
              <p className="mt-1 max-w-md text-[13px] text-muted">{fmt(s.goalNote, { goal: overview.goal })}</p>
            </div>
            <WeekStrip size="lg" days={overview.week} locale={locale} labels={{ counted: s.counted, missed: s.missed }} />
          </RimCard>

          <section className="mb-8">
            <SectionTitle title={s.yourDecks} />
            <ul className="space-y-3">
              {overview.decks.map((d) => {
                const todo = totalOf(d.left);
                return (
                  <li key={d.id}>
                    <RimCard className="flex flex-wrap items-center gap-x-8 gap-y-4">
                      <div className="min-w-0 flex-1 basis-64">
                        <h3 className="truncate text-base font-semibold text-ink">{d.title}</h3>
                        <p className="mt-0.5 truncate text-[13px] text-muted">{[d.courseTitle, d.description].filter(Boolean).join(" · ")}</p>
                        <div className="mt-3 flex flex-wrap items-center gap-2">
                          <Badge tone="info">{t.modes[d.mode]}</Badge>
                          <Badge>
                            {s.seen}: {d.seen}/{d.cards}
                          </Badge>
                          <Badge tone="ok">
                            {s.mastered}: {d.mastered}
                          </Badge>
                        </div>
                        <ProgressBar className="mt-3" label={d.title} value={d.cards > 0 ? (d.seen / d.cards) * 100 : 0} />
                      </div>
                      <div className="flex min-w-40 flex-col items-center gap-3 sm:items-end">
                        {todo > 0 ? (
                          <>
                            <KindCounts counts={d.left} />
                            <a href={study(d.id)} className={buttonClass({})}>
                              {s.studyDeck}
                            </a>
                          </>
                        ) : (
                          <>
                            <Badge tone="ok" dot>
                              {s.doneDeck}
                            </Badge>
                            {d.nextDueAt && <span className="text-xs text-muted">{fmt(s.nextCards, { time: formatInterval((Date.parse(d.nextDueAt) - now) / 1000, t.units) })}</span>}
                          </>
                        )}
                      </div>
                    </RimCard>
                  </li>
                );
              })}
            </ul>
          </section>

          <Alert tone="info">
            <strong className="font-semibold">{s.offline.title}.</strong> {s.offline.body}
          </Alert>
          <PrepareOffline />
        </>
      )}
    </>
  );
}
