import { describe, expect, it } from "vitest";
import { acceptedAnswers, isCorrectAnswer, normalizeAnswer } from "./answer";

describe("normalizeAnswer", () => {
  it("ignores capitals, punctuation and spacing", () => {
    expect(normalizeAnswer("  The   Heart! ")).toBe("the heart");
    expect(normalizeAnswer("well-known")).toBe("well known");
  });

  it("treats Tajik letters and the plain ones next to them alike", () => {
    expect(normalizeAnswer("Шаҳрвандӣ")).toBe(normalizeAnswer("шахрванди"));
    expect(normalizeAnswer("қӯрғон")).toBe(normalizeAnswer("курgон".replace("g", "г")));
    expect(normalizeAnswer("Ёр")).toBe("ер");
  });

  it("treats every apostrophe the same, so Uzbek and English words type on any keyboard", () => {
    expect(normalizeAnswer("o‘zbek")).toBe(normalizeAnswer("o'zbek"));
    expect(normalizeAnswer("don’t")).toBe("don't");
  });

  it("reads compatibility forms as plain digits", () => {
    expect(normalizeAnswer("x²")).toBe("x2");
  });
});

describe("acceptedAnswers", () => {
  it("splits alternatives written with ' / ' or on separate lines", () => {
    expect(acceptedAnswers("to run / to manage")).toEqual(["to run", "to manage"]);
    expect(acceptedAnswers("Dushanbe\nStalinabad")).toEqual(["dushanbe", "stalinabad"]);
  });

  it("accepts a bracketed part with or without it", () => {
    expect(acceptedAnswers("to run (a business)")).toEqual(["to run a business", "to run"]);
  });

  it("does not split on a slash inside a word", () => {
    expect(acceptedAnswers("and/or")).toEqual(["and or"]);
  });
});

describe("isCorrectAnswer", () => {
  it("accepts any listed answer", () => {
    expect(isCorrectAnswer("To Manage.", "to run / to manage")).toBe(true);
    expect(isCorrectAnswer("to run", "to run (a business)")).toBe(true);
  });

  it("is strict about the word itself", () => {
    expect(isCorrectAnswer("effect", "affect")).toBe(false);
    expect(isCorrectAnswer("heart", "hearts")).toBe(false);
  });

  it("never accepts an empty answer, even for a card with an empty-looking back", () => {
    expect(isCorrectAnswer("", "answer")).toBe(false);
    expect(isCorrectAnswer("  ", "answer")).toBe(false);
    expect(isCorrectAnswer("!!!", "...")).toBe(false);
  });
});
