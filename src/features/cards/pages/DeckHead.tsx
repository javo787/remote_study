import { ArrowLeft } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import Link from "@/components/ui/Link";
import { PageHeader } from "@/components/ui/PageHeader";
import { TabsNav } from "@/components/ui/TabsNav";
import { fmt, getDictionary, withLocale } from "@/lib/i18n";
import { getDeckHead } from "@/server/dal/decks.dal";
import type { Locale } from "@/types";
import { PublishButton } from "../manage/DeckControls";
import type { Area } from "../schema";

export type DeckHeadData = Awaited<ReturnType<typeof getDeckHead>>;

/** The top of every page of one deck: where it is, what it is, whether students see it, and the four tabs. */
export function DeckHead({ locale, area, head }: { locale: Locale; area: Area; head: DeckHeadData }) {
  const t = getDictionary(locale).cards;
  const base = withLocale(locale, `/${area}/cards`);
  const own = `${base}/${head.id}`;
  return (
    <>
      <Link href={base} className="mb-5 inline-flex items-center gap-2 text-sm font-semibold text-muted transition hover:text-ink">
        <ArrowLeft className="size-4 rtl:rotate-180" aria-hidden="true" />
        {t.title}
      </Link>
      <PageHeader
        className="!mb-5 sm:!mb-6"
        title={head.title}
        subtitle={
          <>
            <Link href={`${base}/class/${head.courseId}`} className="font-medium text-ink-2 underline-offset-2 hover:underline">
              {head.courseTitle}
            </Link>
            {head.description ? ` · ${head.description}` : ""}
          </>
        }
        actions={
          <>
            <Badge tone={head.status === "published" ? "ok" : "neutral"} dot>
              {t.status[head.status]}
            </Badge>
            <Badge tone="info">{t.modes[head.answerMode]}</Badge>
            <Badge>{fmt(t.manage.cardsCount, { n: head.cards })}</Badge>
            <PublishButton area={area} deckId={head.id} status={head.status} />
          </>
        }
      />
      <TabsNav
        className="mb-6"
        ariaLabel={head.title}
        items={[
          { href: own, label: t.manage.tabs.progress, exact: true },
          { href: `${own}/cards`, label: t.manage.tabs.cards },
          { href: `${own}/preview`, label: t.manage.tabs.preview },
          { href: `${own}/settings`, label: t.manage.tabs.settings },
        ]}
      />
    </>
  );
}
