import { router } from "expo-router";
import { nextTurn } from "../../src/core/study";
import { useApp } from "../../src/data/app";
import { Button, Card, Screen, SyncLine, T } from "../../src/ui/components";

export default function Cards() {
  const { library, skew, t, s } = useApp();
  const now = Date.now() + skew;
  const decks = library?.decks ?? [];

  return (
    <Screen>
      <SyncLine />
      {!library ? (
        <Card>
          <T>{s.needsSync}</T>
        </Card>
      ) : decks.length === 0 ? (
        <Card>
          <T size="heading">{t.cards.student.noDecks.title}</T>
        </Card>
      ) : (
        decks.map((deck) => {
          const { left } = nextTurn(library, now, deck.id);
          const total = left.new + left.learning + left.review;
          return (
            <Card key={deck.id}>
              <T size="heading">{deck.title}</T>
              <T tone="muted">
                {t.cards.kinds.new}: {left.new} · {t.cards.kinds.learning}: {left.learning} · {t.cards.kinds.review}: {left.review}
              </T>
              {total > 0 ? (
                <Button label={t.cards.student.studyDeck} onPress={() => router.push({ pathname: "/study", params: { deck: deck.id } })} />
              ) : (
                <T tone="ok">{t.cards.student.doneDeck}</T>
              )}
            </Card>
          );
        })
      )}
      <T size="small" tone="muted">
        {s.typedOnSite}
      </T>
    </Screen>
  );
}
