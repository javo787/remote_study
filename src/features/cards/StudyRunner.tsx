"use client";

import { ArrowLeft, Clock, Flame, LoaderCircle, LockKeyhole, PartyPopper, WifiOff } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { useI18n } from "@/components/layout/Providers";
import { Alert } from "@/components/ui/Alert";
import { Button, ButtonLink, buttonClass } from "@/components/ui/Button";
import { ProgressBar } from "@/components/ui/Progress";
import { fmt, withLocale } from "@/lib/i18n";
import { formatInterval } from "@/lib/srs/format";
import type { Locale } from "@/types";
import { StudyCard, VerdictView, type Verdict } from "./StudyCard";
import { KindCounts, Message, SyncChip } from "./StudyParts";
import type { Snapshot, StudyController } from "./offline/controller";
import { keepStudyOfflineSoon } from "./offline/keep";
import { useStudy } from "./offline/useStudy";

interface Params {
  deck?: string;
  /** Loaded invisibly from the cards overview: gets the cards and the screen onto the device, shows nothing. */
  prepare: boolean;
}

/** The address carries the choices (`?deck=`), because the page itself is the same static page for everybody. */
function readParams(): Params {
  const query = new URLSearchParams(window.location.search);
  const deck = query.get("deck");
  return { ...(deck && /^[\w-]{1,80}$/.test(deck) ? { deck } : {}), prepare: query.get("prepare") === "1" };
}

/**
 * The study screen. It is a static page that does not know who is looking: the cards come from `/api/cards`, or from the
 * device when there is no connection, and the service worker keeps the page itself, so all of it works offline.
 */
export function StudyRunner({ locale }: { locale: Locale }) {
  const [params, setParams] = useState<Params | null>(null);
  useEffect(() => setParams(readParams()), []);
  return (
    <div className="lms-portal flex min-h-dvh flex-col bg-background text-ink">
      {params ? <Session locale={locale} deckId={params.deck} prepare={params.prepare} /> : null}
    </div>
  );
}

function Session({ locale, deckId, prepare }: { locale: Locale; deckId?: string; prepare: boolean }) {
  const { controller, snapshot } = useStudy(deckId);
  useEffect(() => keepStudyOfflineSoon(), []);
  if (prepare) return null;

  return (
    <div className="mx-auto flex w-full max-w-xl flex-1 flex-col px-4 pt-3 sm:px-6">
      {snapshot && controller ? <Screen locale={locale} controller={controller} snapshot={snapshot} deckId={deckId} /> : <Loading />}
    </div>
  );
}

function Loading() {
  const { t } = useI18n();
  return (
    <Message icon={<LoaderCircle className="animate-spin" />} title={t.cards.study.loading} />
  );
}

function Screen({ locale, controller, snapshot, deckId }: { locale: Locale; controller: StudyController; snapshot: Snapshot; deckId?: string }) {
  const { t } = useI18n();
  const s = t.cards.study;
  const [verdict, setVerdict] = useState<Verdict | null>(null);
  const [hurried, setHurried] = useState(false);
  const hurryTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const onRushed = useCallback(() => {
    setHurried(true);
    clearTimeout(hurryTimer.current);
    hurryTimer.current = setTimeout(() => setHurried(false), 5000);
  }, []);
  useEffect(() => () => clearTimeout(hurryTimer.current), []);

  // A card whose time has not come yet: look again when it has.
  const { waitingUntil } = snapshot;
  useEffect(() => {
    if (waitingUntil === null) return;
    const timer = setInterval(() => controller.tick(), 1000);
    return () => clearInterval(timer);
  }, [waitingUntil, controller]);

  const login = `${withLocale(locale, "/auth/login")}?next=${encodeURIComponent(withLocale(locale, "/study"))}`;
  const cabinet = withLocale(locale, "/dashboard/cards");
  const back = (
    <ButtonLink href={cabinet} variant="outline">
      {s.back}
    </ButtonLink>
  );

  let body: React.ReactNode;
  if (verdict) {
    body = <VerdictView verdict={verdict} onContinue={() => setVerdict(null)} />;
  } else if (snapshot.phase === "boot") {
    body = <Loading />;
  } else if (snapshot.phase === "needsInternet") {
    body = (
      <Message icon={<WifiOff />} title={s.needsInternet.title} actions={<><Button onClick={() => void controller.restart()}>{s.needsInternet.retry}</Button>{back}</>}>
        <p>{s.needsInternet.body}</p>
      </Message>
    );
  } else if (snapshot.phase === "signedOut") {
    body = (
      <Message icon={<LockKeyhole />} title={s.signedOut.title} actions={<ButtonLink href={login}>{s.signIn}</ButtonLink>}>
        <p>{s.signedOut.body}</p>
      </Message>
    );
  } else if (snapshot.phase === "forbidden") {
    // eslint-disable-next-line @next/next/no-html-link-for-pages -- /api/open redirects to the signed-in person's own cabinet, so it needs a full page load
    const cabinet = <a href="/api/open" className={buttonClass({})}>{s.forbidden.action}</a>;
    body = (
      <Message icon={<LockKeyhole />} title={s.forbidden.title} actions={cabinet}>
        <p>{s.forbidden.body}</p>
      </Message>
    );
  } else if (snapshot.card) {
    body = (
      <>
        {hurried && <Alert tone="info" className="mb-3">{s.tooFast}</Alert>}
        <StudyCard key={cardKey(snapshot.card)} controller={controller} snapshot={snapshot} card={snapshot.card} onVerdict={setVerdict} onRushed={onRushed} />
      </>
    );
  } else if (snapshot.phase === "ready" && waitingUntil !== null) {
    const seconds = Math.max(0, (waitingUntil - snapshot.now) / 1000);
    body = (
      <Message icon={<Clock />} title={fmt(s.waiting, { time: formatInterval(seconds, t.cards.units) })}>
        <p>{s.waitingBody}</p>
      </Message>
    );
  } else {
    body = <Finish locale={locale} controller={controller} snapshot={snapshot} deckId={deckId} cabinet={cabinet} />;
  }

  const showHeader = snapshot.phase === "ready" || snapshot.phase === "done" || Boolean(verdict);
  return (
    <>
      <header className="space-y-3 pb-3">
        <div className="flex items-center justify-between gap-3">
          <ButtonLink href={cabinet} variant="ghost" size="icon" aria-label={s.back}>
            <ArrowLeft className="size-5 flip-rtl" aria-hidden="true" />
          </ButtonLink>
          <SyncChip snapshot={snapshot} />
        </div>
        {showHeader && (
          <>
            <Goal snapshot={snapshot} />
            <KindCounts counts={snapshot.counts} current={snapshot.card?.kind} />
          </>
        )}
        {snapshot.signedOut && (
          <Alert tone="bad">
            <span>{s.signedOutBanner}</span>{" "}
            <a href={login} className="font-semibold underline">
              {s.signIn}
            </a>
          </Alert>
        )}
        {snapshot.otherAccount && <Alert tone="bad">{s.otherAccountBanner}</Alert>}
        {!snapshot.persistent && <Alert tone="info">{s.memoryOnly}</Alert>}
      </header>
      {body}
    </>
  );
}

/** Today's goal: enough careful answers keep the streak alive. */
function Goal({ snapshot }: { snapshot: Snapshot }) {
  const { t } = useI18n();
  const s = t.cards.study;
  const { answered, goal } = snapshot;
  const reached = answered >= goal;
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between text-xs font-medium text-muted">
        <span>{reached ? s.goalReached : fmt(s.goal, { n: answered, goal })}</span>
        {reached && <Flame className="size-4 text-brand" aria-hidden="true" />}
      </div>
      <ProgressBar value={(answered / goal) * 100} label={fmt(s.goal, { n: answered, goal })} />
    </div>
  );
}

/** A stable key for the card on the screen: a card that comes back after "Again" is a new showing, not the same one. */
const ids = new WeakMap<object, number>();
let lastId = 0;
function cardKey(card: object): number {
  let id = ids.get(card);
  if (id === undefined) {
    id = ++lastId;
    ids.set(card, id);
  }
  return id;
}

function Finish({ locale, controller, snapshot, deckId, cabinet }: { locale: Locale; controller: StudyController; snapshot: Snapshot; deckId?: string; cabinet: string }) {
  const { t } = useI18n();
  const d = t.cards.study.done;
  const { answered, goal, elsewhere, more, pending, skipped } = snapshot;
  // The server marks a day as done when the whole queue is cleared, as well as when enough careful answers were given.
  const counts = answered >= goal || (elsewhere === 0 && !more);
  return (
    <Message
      icon={<PartyPopper />}
      title={d.title}
      actions={
        <>
          {elsewhere > 0 && deckId && (
            <a href={withLocale(locale, "/study")} className="inline-flex h-10 items-center rounded-xl bg-brand px-4 text-sm font-semibold text-[var(--on-primary)]">
              {d.studyAll}
            </a>
          )}
          {more && <Button onClick={() => controller.resume()}>{d.loadMore}</Button>}
          <ButtonLink href={cabinet} variant="outline">
            {d.back}
          </ButtonLink>
        </>
      }
    >
      <p>{fmt(d.careful, { n: answered })}</p>
      <p className={counts ? "font-medium text-[var(--ok)]" : undefined}>{counts ? d.counts : fmt(d.needMore, { n: Math.max(0, goal - answered) })}</p>
      {elsewhere > 0 && <p>{fmt(d.elsewhere, { n: elsewhere })}</p>}
      {more && <p>{d.more}</p>}
      {pending > 0 && <p>{fmt(d.pending, { n: pending })}</p>}
      {skipped > 0 && <p>{fmt(d.skipped, { n: skipped })}</p>}
    </Message>
  );
}
