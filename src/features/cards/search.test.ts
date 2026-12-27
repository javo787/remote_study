import { describe, expect, it } from "vitest";
import { findCards, foldText, indexCards, queryFor } from "./search";

const deck = [
  { front: "machen", back: "qilmoq", extra: "Oddiy fe'llar" },
  { front: "lernen", back: "oʻrganmoq" },
  { front: "die Straße", back: "ko‘cha" },
  { front: "über", back: "ustida" },
  { front: "Школа\nуроки", back: "мактаб" },
  { front: "ёлка", back: "арча" },
];
const index = indexCards(deck);
const numbers = (query: string) => findCards(index, query).map((hit) => hit.number);

describe("finding a card in a deck", () => {
  it("shows every card for an empty or blank query", () => {
    expect(numbers("")).toEqual([1, 2, 3, 4, 5, 6]);
    expect(numbers("   ")).toEqual([1, 2, 3, 4, 5, 6]);
  });

  it("looks in the question, the answer and the note", () => {
    expect(numbers("machen")).toEqual([1]); // question
    expect(numbers("qilmoq")).toEqual([1]); // answer
    expect(numbers("oddiy")).toEqual([1]); // note
  });

  it("finds part of a word", () => {
    expect(numbers("lern")).toEqual([2]);
    expect(numbers("мак")).toEqual([5]);
  });

  it("does not mind capitals or accents", () => {
    expect(numbers("UBER")).toEqual([4]); // über
    expect(numbers("strasse")).toEqual([3]); // Straße
    expect(numbers("STRAßE")).toEqual([3]);
    expect(numbers("елка")).toEqual([6]); // ёлка
    expect(numbers("ЁЛКА")).toEqual([6]);
  });

  it("does not mind which apostrophe is typed, or none", () => {
    // the deck has oʻ (U+02BB); a keyboard gives ' or ‘ or ’
    for (const typed of ["o'rganmoq", "o‘rganmoq", "o’rganmoq", "oʻrganmoq", "o`rganmoq", "organmoq"]) expect(numbers(typed), typed).toEqual([2]);
    expect(numbers("fe'llar")).toEqual([1]);
    expect(numbers("fellar")).toEqual([1]);
  });

  it("wants every word, in any order, even from different sides of the card", () => {
    expect(numbers("qilmoq machen")).toEqual([1]);
    expect(numbers("machen oddiy")).toEqual([1]);
    expect(numbers("machen lernen")).toEqual([]);
  });

  it("reads a question written on two lines as words in a row", () => {
    expect(numbers("школа уроки")).toEqual([5]);
    expect(numbers("школа    уроки")).toEqual([5]);
  });

  it("keeps the number a card has in the whole deck", () => {
    expect(findCards(index, "арча").map((hit) => hit.number)).toEqual([6]);
    expect(findCards(index, "арча")[0]!.card).toBe(deck[5]);
  });

  it("takes symbols as they are: a query is not a pattern", () => {
    expect(numbers(".*")).toEqual([]);
    expect(numbers("(")).toEqual([]);
    expect(numbers("machen|lernen")).toEqual([]);
  });

  it("finds nothing in an empty deck", () => {
    expect(findCards(indexCards([]), "a")).toEqual([]);
  });
});

describe("foldText", () => {
  it("makes one plain line", () => {
    expect(foldText("  Ёлка   О‘рта\n Über ")).toBe("елка орта uber");
  });
});

describe("queryFor", () => {
  it("takes the first line of the question", () => {
    expect(queryFor("Школа\nуроки")).toBe("Школа");
    expect(queryFor("\n  \nsecond line")).toBe("second line");
  });

  it("cuts a long question short, and finds the same card again", () => {
    const front = "x".repeat(300);
    expect(queryFor(front)).toHaveLength(60);
    expect(findCards(indexCards([{ front, back: "y" }]), queryFor(front))).toHaveLength(1);
  });

  it("is empty for an empty question", () => {
    expect(queryFor("")).toBe("");
  });
});
