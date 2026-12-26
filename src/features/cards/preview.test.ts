import { describe, expect, it } from "vitest";
import { asQueueCard, PREVIEW_LIMIT, takePreview, type PreviewCard } from "./preview";

const card: PreviewCard = { id: "c1", front: "machen", back: "qilmoq", extra: "1 · Oddiy fe'llar" };

describe("asQueueCard", () => {
  it("gives a flip card the way the study screen gets one that nobody has answered", () => {
    expect(asQueueCard(card, { id: "d1", title: "German", mode: "flip" })).toEqual({
      cardId: "c1",
      deckId: "d1",
      deckTitle: "German",
      mode: "flip",
      kind: "new",
      front: "machen",
      back: "qilmoq",
      extra: "1 · Oddiy fe'llar",
      dueIn: 0,
      intervals: [0, 0, 0, 0],
    });
  });

  it("keeps the answer of a typed card back, as the server does until it has been typed", () => {
    const queued = asQueueCard(card, { id: "d1", title: "German", mode: "type" });
    expect(queued.mode).toBe("type");
    expect(queued.front).toBe("machen");
    expect(queued).not.toHaveProperty("back");
    expect(queued).not.toHaveProperty("extra");
  });

  it("has no note key when the card has none", () => {
    const { extra: _unused, ...bare } = card;
    expect(asQueueCard(bare, { id: "d1", title: "German", mode: "flip" })).not.toHaveProperty("extra");
  });
});

describe("takePreview", () => {
  const many = Array.from({ length: 120 }, (_, i) => i);

  it("takes the first cards in the order of the deck, and says how many there are", () => {
    const { shown, total } = takePreview(many);
    expect(shown).toHaveLength(PREVIEW_LIMIT);
    expect(shown[0]).toBe(0);
    expect(shown.at(-1)).toBe(PREVIEW_LIMIT - 1);
    expect(total).toBe(120);
  });

  it("takes a short deck whole", () => {
    expect(takePreview([1, 2, 3])).toEqual({ shown: [1, 2, 3], total: 3 });
    expect(takePreview([])).toEqual({ shown: [], total: 0 });
  });

  it("takes as many as it is told to", () => {
    expect(takePreview(many, 5).shown).toEqual([0, 1, 2, 3, 4]);
  });
});
