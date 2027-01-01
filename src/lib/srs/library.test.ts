import { describe, expect, it } from "vitest";
import { applyAnswer, planDay, type StudyLibrary } from "./library";
import type { OfflineAnswer } from "./types";

/** 14:00 in Dushanbe. */
const AT = Date.parse("2026-03-02T09:00:00Z");
const DAY = 86_400_000;

const library = (newPerDay = 2): StudyLibrary => ({
  uid: "s1",
  serverNow: AT,
  day: "2026-03-02",
  cursor: "2026-03-02T08:59:30.000Z",
  decks: [{ id: "d1", version: "v1", title: "Words", newPerDay, reviewsPerDay: 100, today: { newCards: 0, reviews: 0, answered: 0 }, states: {}, cards: ["a", "b", "c", "d"].map((id) => ({ id, front: id, back: `${id}!` })) }],
});

const answer = (cardId: string, at: number, rating: OfflineAnswer["rating"] = 4): OfflineAnswer => ({ key: `${cardId}-${at}`, cardId, rating, durationMs: 4000, at });
const ids = (l: StudyLibrary, at: number) => planDay(l, at).cards.map((c) => c.cardId);

describe("a day planned on the device", () => {
  it("meets new cards in order, up to the daily limit", () => {
    const l = library();
    expect(ids(l, AT)).toEqual(["a", "b"]);
    applyAnswer(l, answer("a", AT));
    expect(ids(l, AT + 1000)).toEqual(["b"]);
    applyAnswer(l, answer("b", AT + 1000));
    expect(ids(l, AT + 2000)).toEqual([]);
    expect(planDay(l, AT + 2000).answeredToday).toBe(2);
  });

  it("gives the next day its own new cards, and brings repeats back when they are due", () => {
    const l = library();
    applyAnswer(l, answer("a", AT, 3)); // a learning step: minutes away
    applyAnswer(l, answer("b", AT + 1000, 4)); // known: days away
    const next = planDay(l, AT + DAY);
    expect(next.cards.map((c) => [c.cardId, c.kind])).toEqual([["a", "learning"], ["c", "new"], ["d", "new"]]);
    expect(next.answeredToday).toBe(0);
    expect(planDay(l, AT + 40 * DAY).cards.map((c) => c.cardId)).toContain("b");
  });

  it("counts an answer once, however often it is applied", () => {
    const l = library();
    expect(applyAnswer(l, answer("a", AT, 3))).toBe(true);
    expect(applyAnswer(l, answer("a", AT, 3))).toBe(false);
    expect(l.decks[0]!.today).toEqual({ newCards: 1, reviews: 0, answered: 1 });
  });
});
