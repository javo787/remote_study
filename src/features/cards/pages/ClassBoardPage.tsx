import { ArrowLeft, Layers } from "lucide-react";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import Link from "@/components/ui/Link";
import { PageHeader, SectionTitle } from "@/components/ui/PageHeader";
import { EmptyState } from "@/components/ui/EmptyState";
import { RimCard } from "@/components/ui/RimCard";
import { fmt, getDictionary, withLocale } from "@/lib/i18n";
import { getClassBoard } from "@/server/dal/progress.dal";
import type { Locale } from "@/types";
import { RemindButton } from "../manage/RemindButton";
import type { Area } from "../schema";
import { ProgressBoard, SummaryTiles } from "./ProgressBoard";
import { orNotFound } from "./shared";

/** Everybody on one course against all its published decks: the page a teacher opens in the morning. */
export async function ClassBoardPage({ locale, area, courseId }: { locale: Locale; area: Area; courseId: string }) {
  const t = getDictionary(locale).cards;
  const p = t.progress;
  const board = await orNotFound(getClassBoard(courseId));
  const base = withLocale(locale, `/${area}/cards`);
  const needNudge = board.rows.some((r) => r.left > 0);

  return (
    <>
      <Link href={base} className="mb-5 inline-flex items-center gap-2 text-sm font-semibold text-muted transition hover:text-ink">
        <ArrowLeft className="size-4 rtl:rotate-180" aria-hidden="true" />
        {t.title}
      </Link>
      <PageHeader title={p.classTitle} subtitle={fmt(p.classSubtitle, { course: board.course.title })} actions={needNudge ? <RemindButton courseId={courseId} /> : undefined} />

      {board.decks.length === 0 ? (
        <Alert tone="info">{p.noDecks}</Alert>
      ) : (
        <>
          <section className="mb-6">
            <SectionTitle title={p.decks} />
            <ul className="flex flex-wrap gap-2">
              {board.decks.map((d) => (
                <li key={d.id}>
                  <Link href={`${base}/${d.id}`} className="inline-flex items-center gap-2 rounded-xl bg-surface px-3 py-2 text-sm font-semibold text-ink ring-1 ring-inset ring-line transition hover:bg-raised">
                    {d.title}
                    <Badge>{d.cards}</Badge>
                  </Link>
                </li>
              ))}
            </ul>
          </section>

          {board.rows.length === 0 ? (
            <RimCard>
              <EmptyState icon={<Layers />} title={p.noStudents} />
            </RimCard>
          ) : (
            <>
              <SummaryTiles summary={board.summary} locale={locale} />
              <ProgressBoard rows={board.rows} locale={locale} />
            </>
          )}
        </>
      )}
    </>
  );
}
