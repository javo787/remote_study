import { Layers, Pencil } from "lucide-react";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";
import Link from "@/components/ui/Link";
import { PageHeader, SectionTitle } from "@/components/ui/PageHeader";
import { RimCard } from "@/components/ui/RimCard";
import { fmt, getDictionary, withLocale } from "@/lib/i18n";
import { DECK_LIMITS } from "@/lib/srs/types";
import { importOptions } from "@/server/dal/anki.dal";
import { getDeckForEdit, getDeckHead, listCardCourseOptions, listCards } from "@/server/dal/decks.dal";
import { getDeckProgress } from "@/server/dal/progress.dal";
import type { Locale } from "@/types";
import { CardsEditor } from "../manage/CardsEditor";
import { CopyDeck, DeleteDeck } from "../manage/DeckControls";
import { DeckForm } from "../manage/DeckForm";
import { DeckPreview } from "../manage/DeckPreview";
import { RemindButton } from "../manage/RemindButton";
import { takePreview } from "../preview";
import type { Area } from "../schema";
import { queryFor } from "../search";
import { DeckHead } from "./DeckHead";
import { ProgressBoard, SummaryTiles } from "./ProgressBoard";
import { orNotFound } from "./shared";

/** Progress: who studied, and which cards the class forgets. */
export async function DeckProgressPage({ locale, area, deckId }: { locale: Locale; area: Area; deckId: string }) {
  const t = getDictionary(locale).cards;
  const p = t.progress;
  const [head, progress] = await orNotFound(Promise.all([getDeckHead(deckId), getDeckProgress(deckId)]));
  const published = head.status === "published";
  const needNudge = published && progress.rows.some((r) => r.left > 0);

  return (
    <>
      <DeckHead locale={locale} area={area} head={head} />
      {!published && (
        <Alert tone="info" className="mb-5">
          {t.manage.draftNote}
        </Alert>
      )}

      {progress.rows.length === 0 ? (
        <RimCard>
          <EmptyState icon={<Layers />} title={p.noStudents} />
        </RimCard>
      ) : (
        <>
          <SummaryTiles summary={progress.summary} locale={locale} />
          {needNudge && (
            <div className="mb-4 flex flex-wrap items-center gap-3">
              <RemindButton courseId={head.courseId} />
            </div>
          )}
          <ProgressBoard rows={progress.rows} locale={locale} />
        </>
      )}

      <section className="mt-10">
        <SectionTitle title={p.hardest} subtitle={p.hardestHint} />
        {progress.hardest.length === 0 ? (
          <p className="text-sm text-muted">{p.noHardest}</p>
        ) : (
          <RimCard pad="sm">
            <ul className="divide-y divide-line/70">
              {progress.hardest.map((c) => (
                <li key={c.cardId} className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2 px-2 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="whitespace-pre-line break-words text-sm font-medium text-ink">{c.front}</p>
                    <p className="mt-0.5 whitespace-pre-line break-words text-[13px] text-muted">{c.back}</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge tone="bad">{fmt(p.forgotten, { n: c.lapses })}</Badge>
                    <Badge>{fmt(p.studentsForgot, { n: c.students })}</Badge>
                    <Link
                      href={`${withLocale(locale, `/${area}/cards/${head.id}/cards`)}?q=${encodeURIComponent(queryFor(c.front))}#card-list`}
                      aria-label={`${p.fixCard}: ${c.front}`}
                      className="ms-1 inline-flex items-center gap-1 rounded-md text-xs font-semibold text-brand-ink hover:underline"
                    >
                      <Pencil className="size-3.5" aria-hidden="true" />
                      {p.fixCard}
                    </Link>
                  </div>
                </li>
              ))}
            </ul>
          </RimCard>
        )}
      </section>
    </>
  );
}

/**
 * Cards: write them one by one; senior teachers and admins can also bring in a whole list or an Anki package. With `query`
 * the list opens narrowed to the cards that contain it (a link from "the hardest cards" brings a teacher straight to one).
 */
export async function DeckCardsPage({ locale, area, deckId, query }: { locale: Locale; area: Area; deckId: string; query?: string }) {
  const [head, cards, imports] = await orNotFound(Promise.all([getDeckHead(deckId), listCards(deckId), importOptions()]));
  return (
    <>
      <DeckHead locale={locale} area={area} head={head} />
      <CardsEditor
        area={area}
        deckId={deckId}
        imports={imports}
        initialQuery={query?.trim().slice(0, 100) ?? ""}
        cards={cards.map((c) => ({ id: c.id, front: c.front, back: c.back, ...(c.extra ? { extra: c.extra } : {}) }))}
      />
    </>
  );
}

/** The deck as a student sees it, card by card. Nothing is kept: it is for looking at what was written. */
export async function DeckPreviewPage({ locale, area, deckId }: { locale: Locale; area: Area; deckId: string }) {
  const t = getDictionary(locale).cards;
  const [head, all] = await orNotFound(Promise.all([getDeckHead(deckId), listCards(deckId)]));
  const { shown, total } = takePreview(all);
  return (
    <>
      <DeckHead locale={locale} area={area} head={head} />
      {head.status !== "published" && (
        <Alert tone="info" className="mb-5">
          {t.manage.draftNote}
        </Alert>
      )}
      {total === 0 ? (
        <RimCard>
          <EmptyState icon={<Layers />} title={t.preview.empty.title}>
            {t.preview.empty.body}
          </EmptyState>
        </RimCard>
      ) : (
        <DeckPreview
          deckId={head.id}
          deckTitle={head.title}
          mode={head.answerMode}
          total={total}
          cards={shown.map((c) => ({ id: c.id, front: c.front, back: c.back, ...(c.extra ? { extra: c.extra } : {}) }))}
        />
      )}
    </>
  );
}

/** Settings: the course, the way students answer, the daily limits; and the copy and delete buttons. */
export async function DeckSettingsPage({ locale, area, deckId }: { locale: Locale; area: Area; deckId: string }) {
  const [head, edit, courses] = await orNotFound(Promise.all([getDeckHead(deckId), getDeckForEdit(deckId), listCardCourseOptions()]));
  // A course that has since been archived or sent back to its teacher is no longer on the list, but the deck still belongs to it.
  const own = courses.some((c) => c.id === head.courseId);
  const options = own ? courses : [{ id: head.courseId, title: head.courseTitle }, ...courses];
  const { input } = edit;
  return (
    <>
      <DeckHead locale={locale} area={area} head={head} />
      <DeckForm
        area={area}
        deckId={deckId}
        courses={options}
        locked={edit.started}
        initial={{
          courseId: input.courseId,
          title: input.title,
          description: input.description ?? "",
          answerMode: input.answerMode,
          newPerDay: String(input.newPerDay),
          reviewsPerDay: String(input.reviewsPerDay),
        }}
      />
      <div className="mt-6 grid items-start gap-6 lg:grid-cols-2">
        {/* A copy goes only where decks are taken; its own course may not be one of them. */}
        {courses.length > 0 && <CopyDeck area={area} deckId={deckId} courses={courses} courseId={own ? head.courseId : courses[0]!.id} />}
        <DeleteDeck area={area} deckId={deckId} title={head.title} />
      </div>
    </>
  );
}

/** A new deck: the course, the title and the way students answer; the cards come next. */
export async function NewDeckPage({ locale, area, course }: { locale: Locale; area: Area; course?: string }) {
  const t = getDictionary(locale).cards;
  const courses = await listCardCourseOptions();
  return (
    <>
      <PageHeader title={t.manage.newDeck} subtitle={t.manage.subtitle} />
      {courses.length === 0 ? (
        <Alert tone="info">{t.manage.needCourse}</Alert>
      ) : (
        <DeckForm
          area={area}
          deckId={null}
          courses={courses}
          initial={{
            courseId: courses.some((c) => c.id === course) ? course! : courses[0]!.id,
            title: "",
            description: "",
            answerMode: "flip",
            newPerDay: String(DECK_LIMITS.newPerDay.default),
            reviewsPerDay: String(DECK_LIMITS.reviewsPerDay.default),
          }}
        />
      )}
    </>
  );
}
