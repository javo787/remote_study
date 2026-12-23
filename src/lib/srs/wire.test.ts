import { describe, expect, it } from "vitest";
import { cardsRequest } from "./wire";
import { SRS } from "./types";

const answer = { key: "k1", cardId: "card-1", rating: 3, durationMs: 4200, at: 1_770_000_000_000 };

describe("cardsRequest", () => {
  it("accepts the three things a browser asks for", () => {
    expect(cardsRequest.safeParse({ op: "queue" }).success).toBe(true);
    expect(cardsRequest.safeParse({ op: "queue", deckId: "d1", exclude: ["a", "b"], limit: SRS.prefetch }).success).toBe(true);
    expect(cardsRequest.safeParse({ op: "typed", cardId: "c1", text: "Paris", durationMs: 5000, key: "k", last: true }).success).toBe(true);
    expect(cardsRequest.safeParse({ op: "sync", uid: "u1", answers: [answer, { ...answer, key: "k2", last: true }] }).success).toBe(true);
    expect(cardsRequest.safeParse({ op: "sync", uid: "u1", answers: [] }).success).toBe(true);
  });

  it("refuses what is not one of them", () => {
    expect(cardsRequest.safeParse({ op: "review", cardId: "c1", rating: 3 }).success).toBe(false);
    expect(cardsRequest.safeParse({}).success).toBe(false);
    expect(cardsRequest.safeParse(null).success).toBe(false);
    expect(cardsRequest.safeParse("queue").success).toBe(false);
  });

  it("keeps a sync request to answers that make sense", () => {
    const sync = (a: unknown) => cardsRequest.safeParse({ op: "sync", uid: "u1", answers: [a] }).success;
    expect(sync(answer)).toBe(true);
    expect(sync({ ...answer, rating: 0 })).toBe(false);
    expect(sync({ ...answer, rating: 5 })).toBe(false);
    expect(sync({ ...answer, rating: 2.5 })).toBe(false);
    expect(sync({ ...answer, rating: "3" })).toBe(false);
    expect(sync({ ...answer, durationMs: -1 })).toBe(false);
    expect(sync({ ...answer, durationMs: 4_000_000 })).toBe(false);
    expect(sync({ ...answer, at: Number.NaN })).toBe(false);
    expect(sync({ ...answer, at: "yesterday" })).toBe(false);
    expect(sync({ ...answer, key: "" })).toBe(false);
    expect(sync({ ...answer, cardId: "x".repeat(81) })).toBe(false);
    expect(sync({ ...answer, last: "yes" })).toBe(false);
  });

  it("caps how much one request may carry", () => {
    const many = (n: number) => Array.from({ length: n }, (_, i) => ({ ...answer, key: `k${i}` }));
    expect(cardsRequest.safeParse({ op: "sync", uid: "u1", answers: many(SRS.syncMax) }).success).toBe(true);
    expect(cardsRequest.safeParse({ op: "sync", uid: "u1", answers: many(SRS.syncMax + 1) }).success).toBe(false);
    expect(cardsRequest.safeParse({ op: "queue", limit: SRS.prefetch + 1 }).success).toBe(false);
    expect(cardsRequest.safeParse({ op: "queue", limit: 0 }).success).toBe(false);
    expect(cardsRequest.safeParse({ op: "queue", exclude: Array.from({ length: SRS.prefetch * 2 + 1 }, (_, i) => `c${i}`) }).success).toBe(false);
  });
});
