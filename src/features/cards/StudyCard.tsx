"use client";

import { CircleCheck, CircleX, CloudOff } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { useI18n } from "@/components/layout/Providers";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Form";
import { RimCard } from "@/components/ui/RimCard";
import { cn } from "@/lib/cn";
import { formatInterval } from "@/lib/srs/format";
import { buttonsFor } from "@/lib/srs/local";
import { DECK_LIMITS, RATINGS, SRS, type QueueCard, type Rating } from "@/lib/srs/types";
import type { Snapshot, StudyController } from "./offline/controller";

/** What the server said about a typed answer, kept on the screen until the student moves on. */
export interface Verdict {
  card: QueueCard;
  text: string;
  correct: boolean;
  expected: string;
  extra?: string;
}

const RATING_TONE: Record<Rating, string> = {
  1: "bg-[var(--st-bad-bg)] text-[var(--st-bad-fg)] ring-[var(--st-bad-fg)]/20",
  2: "bg-[var(--st-warn-bg)] text-[var(--st-warn-fg)] ring-[var(--st-warn-fg)]/20",
  3: "bg-[var(--st-ok-bg)] text-[var(--st-ok-fg)] ring-[var(--st-ok-fg)]/20",
  4: "bg-[var(--st-info-bg)] text-[var(--st-info-fg)] ring-[var(--st-info-fg)]/20",
};
const RATING_KEY = { 1: "again", 2: "hard", 3: "good", 4: "easy" } as const;

/** The card itself: the question, the answer, and what the student can do with them. */
function Face({ card, answer, children }: { card: QueueCard; answer?: ReactNode; children?: ReactNode }) {
  return (
    <RimCard pad="lg" className="flex min-h-[38dvh] flex-1 flex-col justify-center text-center">
      <p className="text-xs font-semibold uppercase tracking-wide text-muted">{card.deckTitle}</p>
      <p className="mt-4 whitespace-pre-wrap break-words text-2xl font-semibold leading-snug text-ink sm:text-3xl">{card.front}</p>
      {answer && (
        <>
          <hr className="mx-auto my-6 w-16 border-line" />
          {answer}
        </>
      )}
      {children}
    </RimCard>
  );
}

const Answer = ({ children }: { children: ReactNode }) => <p className="whitespace-pre-wrap break-words text-xl font-medium text-brand-ink sm:text-2xl">{children}</p>;
const Note = ({ children }: { children: ReactNode }) => <p className="mt-4 whitespace-pre-wrap break-words text-sm text-muted">{children}</p>;

/** The bar at the bottom of the screen, where a thumb is. */
function Dock({ children }: { children: ReactNode }) {
  return <div className="sticky bottom-0 -mx-4 mt-4 bg-gradient-to-t from-background from-70% to-transparent px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-4 sm:-mx-6 sm:px-6">{children}</div>;
}

interface Props {
  controller: StudyController;
  snapshot: Snapshot;
  card: QueueCard;
  onVerdict: (verdict: Verdict) => void;
  onRushed: () => void;
}

/** One card on the screen. Mounted afresh for every card, so what the student has typed or revealed never leaks into the next one. */
export function StudyCard({ controller, snapshot, card, onVerdict, onRushed }: Props) {
  const { t } = useI18n();
  const s = t.cards.study;
  const [revealed, setRevealed] = useState(false);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<"offline" | "failed" | "signedOut" | null>(null);
  const shownAt = useRef(0);
  const typed = card.mode === "type";

  useEffect(() => {
    shownAt.current = performance.now();
  }, []);

  const rate = useCallback(
    (rating: Rating) => {
      const took = performance.now() - shownAt.current;
      controller.rate(rating, took);
      if (took < SRS.rushedMs) onRushed();
    },
    [controller, onRushed],
  );

  // Space or Enter turns the card over, 1 to 4 rate it. Only the numbers rate: one key for everything would make tapping through too easy.
  useEffect(() => {
    if (typed) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT" || target.isContentEditable)) return;
      if (!revealed && (event.key === " " || event.key === "Enter")) {
        event.preventDefault();
        setRevealed(true);
      } else if (revealed && event.key >= "1" && event.key <= "4") {
        event.preventDefault();
        rate(Number(event.key) as Rating);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [typed, revealed, rate]);

  /* ---- a card the student turns over ---- */
  if (!typed) {
    const waits = buttonsFor(card, snapshot.now);
    return (
      <>
        <Face
          card={card}
          answer={
            revealed && (
              <div aria-live="polite">
                <Answer>{card.back}</Answer>
                {card.extra && <Note>{card.extra}</Note>}
              </div>
            )
          }
        />
        <Dock>
          {revealed ? (
            <div role="group" aria-label={s.answer} className="grid grid-cols-4 gap-2">
              {RATINGS.map((rating, i) => (
                <button
                  key={rating}
                  type="button"
                  onClick={() => rate(rating)}
                  className={cn("flex h-[68px] flex-col items-center justify-center rounded-2xl px-1 text-sm font-semibold ring-1 ring-inset transition active:scale-95", RATING_TONE[rating])}
                >
                  <span>{t.cards.rating[RATING_KEY[rating]]}</span>
                  <span className="mt-0.5 text-[11px] font-medium opacity-80">{formatInterval(waits[i]!, t.cards.units)}</span>
                  <kbd className="sr-only sm:not-sr-only sm:mt-0.5 sm:text-[10px] sm:font-medium sm:opacity-60">{rating}</kbd>
                </button>
              ))}
            </div>
          ) : (
            <Button size="lg" className="w-full" onClick={() => setRevealed(true)}>
              {s.show}
            </Button>
          )}
        </Dock>
      </>
    );
  }

  /* ---- a card the student types the answer to: only the server can judge it ---- */
  const unreachable = !snapshot.online || problem === "offline";
  const submit = async () => {
    if (busy || !text.trim() || unreachable) return;
    setBusy(true);
    setProblem(null);
    const took = performance.now() - shownAt.current;
    const result = await controller.typed(text, took);
    setBusy(false);
    if (!result.ok) {
      setProblem(result.reason);
      return;
    }
    onVerdict({ card, text, correct: result.correct, expected: result.expected, ...(result.extra ? { extra: result.extra } : {}) });
    if (took < SRS.rushedMs) onRushed();
  };

  return (
    <>
      <Face card={card} />
      <Dock>
        <div className="space-y-3">
          {unreachable && (
            <Alert tone="info">
              <span className="inline-flex items-center gap-2">
                <CloudOff className="size-4 shrink-0" aria-hidden="true" />
                {s.typedOffline}
              </span>
            </Alert>
          )}
          {problem === "failed" && <Alert tone="bad">{s.typedFailed}</Alert>}
          {problem === "signedOut" && <Alert tone="bad">{s.typedSignedOut}</Alert>}
          <label htmlFor="typed-answer" className="sr-only">
            {s.typeLabel}
          </label>
          <Input
            id="typed-answer"
            value={text}
            onChange={(event) => setText(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.nativeEvent.isComposing) {
                event.preventDefault();
                void submit();
              }
            }}
            placeholder={s.typePlaceholder}
            maxLength={DECK_LIMITS.typed}
            autoComplete="off"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            disabled={busy || unreachable}
            className="h-14 text-base"
          />
          <div className="grid grid-cols-[1fr_auto] gap-2">
            <Button size="lg" onClick={() => void submit()} disabled={busy || !text.trim() || unreachable}>
              {busy ? s.checking : s.check}
            </Button>
            {(unreachable || problem) && (
              <Button size="lg" variant="outline" onClick={() => controller.skip()}>
                {s.skip}
              </Button>
            )}
          </div>
        </div>
      </Dock>
    </>
  );
}

/** What the server made of a typed answer. The card has already moved on in the controller; the student moves on when they are ready. */
export function VerdictView({ verdict, onContinue }: { verdict: Verdict; onContinue: () => void }) {
  const { t } = useI18n();
  const s = t.cards.study;
  const Icon = verdict.correct ? CircleCheck : CircleX;
  return (
    <>
      <Face card={verdict.card}>
        <div aria-live="polite" className="mt-6 space-y-4 text-start">
          <p className={cn("flex items-center justify-center gap-2 text-lg font-semibold", verdict.correct ? "text-[var(--ok)]" : "text-[var(--bad)]")}>
            <Icon className="size-6" aria-hidden="true" />
            {verdict.correct ? s.correct : s.incorrect}
          </p>
          {!verdict.correct && (
            <div className="rounded-xl bg-raised px-4 py-3">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted">{s.youWrote}</p>
              <p className="mt-1 whitespace-pre-wrap break-words text-ink-2">{verdict.text}</p>
            </div>
          )}
          <div className="rounded-xl bg-brand-dim px-4 py-3">
            <p className="text-xs font-semibold uppercase tracking-wide text-brand-ink">{s.rightAnswer}</p>
            <p className="mt-1 whitespace-pre-wrap break-words text-lg font-medium text-ink">{verdict.expected}</p>
            {verdict.extra && <p className="mt-2 whitespace-pre-wrap break-words text-sm text-muted">{verdict.extra}</p>}
          </div>
        </div>
      </Face>
      <Dock>
        <Button size="lg" className="w-full" onClick={onContinue} autoFocus>
          {s.continue}
        </Button>
      </Dock>
    </>
  );
}
