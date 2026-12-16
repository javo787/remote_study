import { describe, expect, it } from "vitest";
import { DECK_LIMITS } from "@/lib/srs/types";
import { parseCards } from "./import";

describe("parseCards", () => {
  it("reads question | answer | note", () => {
    const { cards, issues } = parseCards("heart | the organ that pumps blood | Latin: cor\nliver | the largest gland");
    expect(issues).toEqual([]);
    expect(cards).toEqual([
      { front: "heart", back: "the organ that pumps blood", extra: "Latin: cor" },
      { front: "liver", back: "the largest gland" },
    ]);
  });

  it("reads tabs, as pasted from a spreadsheet or exported by Anki", () => {
    expect(parseCards("apple\tолма\nbook\tкитоб\tnoun").cards).toEqual([
      { front: "apple", back: "олма" },
      { front: "book", back: "китоб", extra: "noun" },
    ]);
  });

  it("reads semicolons", () => {
    expect(parseCards("capital of Tajikistan; Dushanbe").cards).toEqual([{ front: "capital of Tajikistan", back: "Dushanbe" }]);
  });

  it("lets a tab win over other separators, so the other marks can be part of the text", () => {
    expect(parseCards("a | b\tc ; d").cards).toEqual([{ front: "a | b", back: "c ; d" }]);
  });

  it("keeps whatever follows the second separator in the note", () => {
    expect(parseCards("q | a | note | more").cards).toEqual([{ front: "q", back: "a", extra: "note | more" }]);
  });

  it("ignores blank lines and Anki's header lines", () => {
    const { cards, issues } = parseCards("#separator:tab\n#html:true\n\nx\ty\r\n\r\n");
    expect(cards).toEqual([{ front: "x", back: "y" }]);
    expect(issues).toEqual([]);
  });

  it("turns the little HTML Anki leaves behind into plain text", () => {
    expect(parseCards("H<sub>2</sub>O\twater<br>the liquid&nbsp;one &amp; only").cards).toEqual([{ front: "H<sub>2</sub>O", back: "water\nthe liquid one & only" }]);
  });

  it("reports what it cannot use, by line", () => {
    const { cards, issues, skipped } = parseCards("fine | card\nno separator here\n | no front\nno back |\nfine | card\nok | ok");
    expect(cards.map((c) => c.front)).toEqual(["fine", "ok"]);
    expect(skipped).toBe(4);
    expect(issues).toEqual([
      { line: 2, kind: "no-separator", excerpt: "no separator here" },
      { line: 3, kind: "no-front", excerpt: "| no front" },
      { line: 4, kind: "no-back", excerpt: "no back |" },
      { line: 5, kind: "duplicate", excerpt: "fine | card" },
    ]);
  });

  it("calls a card with the same words a duplicate however it is spaced or capitalised", () => {
    expect(parseCards("Heart | Organ\nheart  |  organ").cards).toHaveLength(1);
  });

  it("skips texts that are too long", () => {
    const long = "x".repeat(DECK_LIMITS.front + 1);
    const { cards, issues } = parseCards(`${long} | a\nq | ${"y".repeat(DECK_LIMITS.back + 1)}`);
    expect(cards).toEqual([]);
    expect(issues.map((i) => i.kind)).toEqual(["too-long", "too-long"]);
  });

  it("shortens a long line in its report", () => {
    const { issues } = parseCards("z".repeat(200));
    expect(issues[0]!.excerpt).toHaveLength(58);
  });
});
