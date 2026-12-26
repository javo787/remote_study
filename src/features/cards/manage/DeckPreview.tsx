"use client";

import { ChevronLeft, ChevronRight, PartyPopper } from "lucide-react";
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { useI18n } from "@/components/layout/Providers";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Form";
import { cn } from "@/lib/cn";
import { fmt } from "@/lib/i18n";
import { isCorrectAnswer } from "@/lib/srs/answer";
import { formatInterval } from "@/lib/srs/format";
import { buttonsFor } from "@/lib/srs/local";
import { DECK_LIMITS, RATINGS, type AnswerMode, type QueueCard } from "@/lib/srs/types";
import { asQueueCard, type PreviewCard } from "../preview";
import { Answer, Dock, Face, Note, RATING_KEY, RATING_TONE, VerdictView, type Verdict } from "../StudyCard";
import { Message } from "../StudyParts";

interface Props {
  deckId: string;
  deckTitle: string;
  mode: AnswerMode;
  /** The first cards of the deck, in the deck's order. */
  cards: PreviewCard[];
  /** How many cards the deck has. */
  total: number;
}

const typing = (target: EventTarget | null) => {
  const el = target as HTMLElement | null;
  return !!el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable);
};

/**
 * A deck the way a student sees it: the same card, the same buttons, the same typed answer. It only looks: no answer is
 * kept anywhere and no card is scheduled, so whoever writes the deck can go through it as often as they like, back and
 * forth, without touching anybody's progress.
 */
export function DeckPreview({ deckId, deckTitle, mode, cards, total }: Props) {
  const { t } = useI18n();
  const p = t.cards.preview;
  const queue = useMemo(() => cards.map((c) => asQueueCard(c, { id: deckId, title: deckTitle, mode })), [cards, deckId, deckTitle, mode]);
  const count = cards.length;
  const [index, setIndex] = useState(0);
  const [verdict, setVerdict] = useState<Verdict | null>(null);

  /** `count` is the place after the last card: the end. */
  const go = useCallback(
    (to: number) => {
      setVerdict(null);
      setIndex(Math.min(Math.max(to, 0), count));
    },
    [count],
  );

  // The arrows go through the deck; a key pressed in a field belongs to the field.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey || typing(event.target)) return;
      if (event.key === "ArrowRight") go(index + 1);
      else if (event.key === "ArrowLeft") go(index - 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [go, index]);

  const card = cards[index];
  const queued = queue[index];
  let body: ReactNode;
  if (verdict) {
    body = <VerdictView verdict={verdict} onContinue={() => go(index + 1)} />;
  } else if (!card || !queued) {
    body = (
      <Message icon={<PartyPopper />} title={p.end.title} actions={<Button onClick={() => go(0)}>{p.restart}</Button>}>
        <p>{p.end.body}</p>
      </Message>
    );
  } else if (mode === "type") {
    body = <TypedCard key={index} card={card} queued={queued} onVerdict={setVerdict} />;
  } else {
    body = <FlipCard key={index} card={card} queued={queued} onNext={() => go(index + 1)} />;
  }

  return (
    <div className="mx-auto flex w-full max-w-xl flex-col px-4 sm:px-6">
      <Alert tone="info" className="mb-4">
        {p.note}
      </Alert>
      <div className="mb-3 flex items-center justify-between gap-2">
        <Button variant="ghost" size="icon" aria-label={p.previous} onClick={() => go(index - 1)} disabled={index === 0}>
          <ChevronLeft className="size-5 rtl:rotate-180" aria-hidden="true" />
        </Button>
        <p className="text-sm font-medium tabular-nums text-muted" aria-live="polite">
          {fmt(p.position, { n: Math.min(index + 1, count), total: count })}
        </p>
        <Button variant="ghost" size="icon" aria-label={p.next} onClick={() => go(index + 1)} disabled={index >= count}>
          <ChevronRight className="size-5 rtl:rotate-180" aria-hidden="true" />
        </Button>
      </div>
      {body}
      {total > count && <p className="mt-4 text-center text-xs text-muted">{fmt(p.shown, { n: count, total })}</p>}
    </div>
  );
}

/** A card the student turns over: the question, then the answer with the four buttons, as on the study screen. */
function FlipCard({ card, queued, onNext }: { card: PreviewCard; queued: QueueCard; onNext: () => void }) {
  const { t } = useI18n();
  const s = t.cards.study;
  const [revealed, setRevealed] = useState(false);
  const waits = useMemo(() => buttonsFor(queued, Date.now()), [queued]);

  // Space or Enter turns the card over, 1 to 4 press a button: the same keys as for the student.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey || typing(event.target)) return;
      if (!revealed && (event.key === " " || event.key === "Enter")) {
        event.preventDefault();
        setRevealed(true);
      } else if (revealed && event.key >= "1" && event.key <= "4") {
        event.preventDefault();
        onNext();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [revealed, onNext]);

  return (
    <>
      <Face
        card={queued}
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
                onClick={onNext}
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

/** A card the student types the answer to. Here the page can judge it itself, with the same rules as the server. */
function TypedCard({ card, queued, onVerdict }: { card: PreviewCard; queued: QueueCard; onVerdict: (verdict: Verdict) => void }) {
  const { t } = useI18n();
  const s = t.cards.study;
  const [text, setText] = useState("");

  const submit = () => {
    if (!text.trim()) return;
    onVerdict({ card: queued, text, correct: isCorrectAnswer(text, card.back), expected: card.back, ...(card.extra ? { extra: card.extra } : {}) });
  };

  return (
    <>
      <Face card={queued} />
      <Dock>
        <div className="space-y-3">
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
                submit();
              }
            }}
            placeholder={s.typePlaceholder}
            maxLength={DECK_LIMITS.typed}
            autoComplete="off"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            className="h-14 text-base"
          />
          <Button size="lg" className="w-full" onClick={submit} disabled={!text.trim()}>
            {s.check}
          </Button>
        </div>
      </Dock>
    </>
  );
}
