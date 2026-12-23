import { describe, expect, it } from "vitest";
import { clozeAnswers, clozeNumbers, clozeQuestion, clozeRevealed, parseCloze } from "./cloze";

describe("cloze", () => {
  const text = "The {{c1::mitochondrion}} is the powerhouse of the {{c2::cell::part of an organism}}.";

  it("hides the cloze the card is about and shows the others", () => {
    expect(clozeQuestion(text, 1)).toBe("The […] is the powerhouse of the cell.");
    expect(clozeQuestion(text, 2)).toBe("The mitochondrion is the powerhouse of the [part of an organism].");
    expect(clozeRevealed(text)).toBe("The mitochondrion is the powerhouse of the cell.");
  });

  it("knows what a card hides, in the order it appears", () => {
    expect(clozeAnswers(text, 1)).toEqual(["mitochondrion"]);
    expect(clozeAnswers("{{c1::DNA}} is copied before {{c1::mitosis}}.", 1)).toEqual(["DNA", "mitosis"]);
    expect(clozeAnswers(text, 3)).toEqual([]);
    expect(clozeNumbers("{{c2::b}} {{c1::a}} {{c2::c}} {{c10::d}}")).toEqual([1, 2, 10]);
  });

  it("reads a cloze that spans lines, holds HTML or another cloze", () => {
    expect(clozeQuestion("a {{c1::line one\nline two}} b", 1)).toBe("a […] b");
    expect(clozeAnswers("{{c1::<b>bold</b> and <i>italic</i>}}", 1)).toEqual(["<b>bold</b> and <i>italic</i>"]);
    const nested = "{{c1::outer {{c2::inner}} end}}";
    expect(clozeQuestion(nested, 1)).toBe("[…]");
    expect(clozeQuestion(nested, 2)).toBe("outer […] end");
    expect(clozeAnswers(nested, 2)).toEqual(["inner"]);
    expect(clozeAnswers(nested, 1)).toEqual(["outer inner end"]);
    expect(clozeRevealed(nested)).toBe("outer inner end");
  });

  it("takes the hint from after the last :: of the cloze's own text", () => {
    expect(parseCloze("{{c1::answer::hint}}")).toEqual([{ n: 1, body: ["answer"], hint: "hint" }]);
    expect(clozeQuestion("{{c1::a::b::the hint}}", 1)).toBe("[the hint]");
    expect(clozeAnswers("{{c1::a::b::the hint}}", 1)).toEqual(["a::b"]);
    // An empty hint is no hint.
    expect(clozeQuestion("{{c1::a::}}", 1)).toBe("[…]");
  });

  it("does not choke on what is almost a cloze", () => {
    expect(clozeRevealed("{{c1::never closed")).toBe("never closed");
    expect(clozeQuestion("{{c::not a number}} and {{cx::no}} and {{c1:single colon}}", 1)).toBe("{{c::not a number}} and {{cx::no}} and {{c1:single colon}}");
    expect(clozeRevealed("}} stray")).toBe("}} stray");
    expect(clozeNumbers("no clozes")).toEqual([]);
  });

  it("is not made to run out of stack by a deeply nested text", () => {
    const deep = "{{c1::".repeat(50_000) + "x" + "}}".repeat(50_000);
    expect(() => clozeAnswers(deep, 1)).not.toThrow();
    const started = Date.now();
    clozeQuestion("{{c1::a}}".repeat(50_000), 1);
    expect(Date.now() - started).toBeLessThan(2000);
  });
});
