import { Layers, Plus } from "lucide-react";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { ButtonLink } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import Link from "@/components/ui/Link";
import { PageHeader, SectionTitle } from "@/components/ui/PageHeader";
import { RimCard } from "@/components/ui/RimCard";
import { Table, TableShell, TD, TH, THead, TR } from "@/components/ui/Table";
import { getDictionary, withLocale } from "@/lib/i18n";
import { listCardCourseOptions, listManagedDecks } from "@/server/dal/decks.dal";
import type { Locale } from "@/types";
import type { Area } from "../schema";

/** Every deck the person may manage, with how many of the class studied today. */
export async function DeckListPage({ locale, area }: { locale: Locale; area: Area }) {
  const t = getDictionary(locale).cards;
  const m = t.manage;
  const [decks, courses] = await Promise.all([listManagedDecks(), listCardCourseOptions()]);
  const base = withLocale(locale, `/${area}/cards`);

  const add =
    courses.length > 0 ? (
      <ButtonLink href={`${base}/new`}>
        <Plus className="size-4" aria-hidden="true" />
        {m.newDeck}
      </ButtonLink>
    ) : undefined;

  // The classes that have something to look at.
  const classes = [...new Map(decks.filter((d) => d.status === "published").map((d) => [d.courseId, d.courseTitle])).entries()];

  return (
    <>
      <PageHeader title={t.title} subtitle={m.subtitle} actions={add} />
      {courses.length === 0 && (
        <Alert tone="info" className="mb-5">
          {m.needCourse}
        </Alert>
      )}

      {decks.length === 0 ? (
        <RimCard>
          <EmptyState icon={<Layers />} title={m.empty} action={add}>
            {m.emptyBody}
          </EmptyState>
        </RimCard>
      ) : (
        <>
          <TableShell className="mb-8">
            <Table>
              <THead>
                <tr>
                  <TH>{m.table.deck}</TH>
                  <TH>{m.table.course}</TH>
                  <TH className="text-center">{m.table.cards}</TH>
                  <TH className="text-center">{m.table.today}</TH>
                  <TH>{m.table.mode}</TH>
                  <TH>{m.table.status}</TH>
                </tr>
              </THead>
              <tbody>
                {decks.map((d) => (
                  <TR key={d.id}>
                    <TD>
                      <Link href={`${base}/${d.id}`} className="font-semibold text-ink underline-offset-2 hover:underline">
                        {d.title}
                      </Link>
                    </TD>
                    <TD>{d.courseTitle}</TD>
                    <TD className="text-center tabular-nums">{d.cards}</TD>
                    <TD className="text-center tabular-nums">{d.status === "published" ? `${d.studiedToday}/${d.students}` : "–"}</TD>
                    <TD>{t.modes[d.answerMode]}</TD>
                    <TD>
                      <Badge tone={d.status === "published" ? "ok" : "neutral"} dot>
                        {t.status[d.status]}
                      </Badge>
                    </TD>
                  </TR>
                ))}
              </tbody>
            </Table>
          </TableShell>

          {classes.length > 0 && (
            <section>
              <SectionTitle title={m.classProgress} />
              <div className="flex flex-wrap gap-2">
                {classes.map(([id, title]) => (
                  <ButtonLink key={id} size="sm" variant="soft" href={`${base}/class/${id}`}>
                    {title}
                  </ButtonLink>
                ))}
              </div>
            </section>
          )}
        </>
      )}
    </>
  );
}
