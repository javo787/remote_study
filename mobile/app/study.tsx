import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { View } from "react-native";
import { formatInterval } from "@/lib/srs/format";
import { RATINGS, type Rating } from "@/lib/srs/types";
import { nextTurn } from "../src/core/study";
import { useApp } from "../src/data/app";
import { Button, Card, Screen, T, useColors } from "../src/ui/components";

export default function Study() {
  const { deck } = useLocalSearchParams<{ deck?: string }>();
  const { library, skew, rate, sync, t } = useApp();
  const c = useColors();
  const [step, setStep] = useState(0);
  const [shown, setShown] = useState(false);
  const [busy, setBusy] = useState(false);
  const since = useRef(Date.now());
  const answered = useRef(false);

  // Leaving the session is the moment to bring the phone and the server together.
  useEffect(() => () => void (answered.current && sync()), [sync]);

  // The card changes when the student answers, not when a sync brings news while they are looking at it.
  const turn = useMemo(() => (library ? nextTurn(library, Date.now() + skew, deck) : null), [step, !library, deck]);
  const card = turn?.card ?? null;

  useEffect(() => {
    since.current = Date.now();
    setShown(false);
  }, [turn]);

  async function answer(rating: Rating) {
    if (!card || busy) return;
    setBusy(true);
    answered.current = true;
    await rate(card.cardId, rating, Date.now() - since.current);
    setStep((n) => n + 1);
    setBusy(false);
  }

  if (!turn) return null;
  if (!card) {
    return (
      <Screen pull={false}>
        <Card>
          <T size="title" center>
            {t.cards.study.done.title}
          </T>
          <T tone="muted" center>
            {t.cards.study.done.careful.replace("{n}", String(turn.answeredToday))}
          </T>
          <Button label={t.common.back} onPress={() => router.back()} />
        </Card>
      </Screen>
    );
  }

  const colors: Record<Rating, string> = { 1: c.bad, 2: c.brand, 3: c.ok, 4: c.info };
  const names: Record<Rating, string> = { 1: t.cards.rating.again, 2: t.cards.rating.hard, 3: t.cards.rating.good, 4: t.cards.rating.easy };

  const buttons = shown ? (
    <View style={{ flexDirection: "row", gap: 8 }}>
      {RATINGS.map((r) => (
        <View key={r} style={{ flex: 1 }}>
          <Button kind="plain" label={names[r]} note={formatInterval(card.intervals[r - 1]!, t.cards.units)} color={colors[r]} disabled={busy} onPress={() => void answer(r)} />
        </View>
      ))}
    </View>
  ) : (
    <Button label={t.cards.study.show} onPress={() => setShown(true)} />
  );

  return (
    <Screen pull={false} footer={buttons}>
      <T size="small" tone="muted" center>
        {card.deckTitle} · {turn.left.new + turn.left.learning + turn.left.review}
      </T>
      <Card>
        <View style={{ minHeight: 220, justifyContent: "center", gap: 16 }}>
          <T size="card" center>
            {card.front}
          </T>
          {shown ? (
            <View style={{ borderTopWidth: 1, borderColor: c.line, paddingTop: 16, gap: 8 }}>
              <T size="card" center bold>
                {card.back}
              </T>
              {card.extra ? (
                <T tone="muted" center>
                  {card.extra}
                </T>
              ) : null}
            </View>
          ) : null}
        </View>
      </Card>
    </Screen>
  );
}
