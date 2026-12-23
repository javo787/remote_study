import { describe, expect, it } from "vitest";
import { nextSlot, returnsToday, type Slot } from "./session";
import type { QueueCard } from "./types";

const MIN = 60_000;
const NOW = 1_000_000_000_000;

const card = (id: string): QueueCard => ({ cardId: id, deckId: "d", deckTitle: "Deck", mode: "flip", kind: "new", front: id, back: id, dueIn: 0, intervals: [60, 360, 600, 86_400] });
const fresh = (id: string): Slot => ({ card: card(id), availableAt: 0 });
const back = (id: string, inMs: number): Slot => ({ card: card(id), availableAt: NOW + inMs });
const ids = (slots: Slot[], index: number) => (index < 0 ? null : slots[index]!.card.cardId);

describe("nextSlot", () => {
  it("shows untouched cards in the order they came", () => {
    const slots = [fresh("a"), fresh("b")];
    expect(ids(slots, nextSlot(slots, NOW))).toBe("a");
  });

  it("brings a forgotten card back as soon as its minute is up, ahead of untouched cards", () => {
    const slots = [fresh("a"), back("x", -5_000)];
    expect(ids(slots, nextSlot(slots, NOW))).toBe("x");
  });

  it("does not interrupt with a card whose time has not come while there is other work", () => {
    const slots = [back("x", 30_000), fresh("a")];
    expect(ids(slots, nextSlot(slots, NOW))).toBe("a");
  });

  it("takes the longest overdue of the cards that are due", () => {
    const slots = [back("late", -10_000), back("later", -90_000)];
    expect(ids(slots, nextSlot(slots, NOW))).toBe("later");
  });

  it("learns ahead when only waiting cards are left, soonest first", () => {
    const slots = [back("ten", 10 * MIN), back("one", MIN)];
    expect(ids(slots, nextSlot(slots, NOW))).toBe("one");
  });

  it("does not pull in a card that is further away than the learn-ahead window", () => {
    expect(nextSlot([back("far", 25 * MIN)], NOW)).toBe(-1);
  });

  it("has nothing to show when the session is empty", () => {
    expect(nextSlot([], NOW)).toBe(-1);
  });
});

describe("returnsToday", () => {
  it("is true for the learning steps and false from the next day on", () => {
    expect(returnsToday(60)).toBe(true);
    expect(returnsToday(600)).toBe(true);
    expect(returnsToday(20 * 60)).toBe(true);
    expect(returnsToday(20 * 60 + 1)).toBe(false);
    expect(returnsToday(86_400)).toBe(false);
  });
});
