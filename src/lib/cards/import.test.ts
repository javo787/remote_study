import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { DECK_LIMITS } from "@/lib/srs/types";
import { parseCards } from "./import";

/** Real exports: Anki 26.11, "Export > Notes in Plain Text", from the same invented notes as the .apkg fixtures. */
const exported = (name: string) => readFileSync(new URL(`../anki/__fixtures__/${name}.txt`, import.meta.url), "utf8");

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

describe("parseCards on what Anki exports", () => {
  const LIST = [
    { front: "go", back: "went, gone" },
    { front: "see", back: "saw\nseen" },
    { front: "take & bring", back: "took < brought (irregular)" },
    { front: "give", back: "gave\ngiven" },
    { front: "heart", back: "the organ" },
    { front: "hello", back: "a greeting" },
    { front: "list", back: "• one\n• two" },
    { front: "tajik: салом", back: "привет — hello" },
  ];

  it("reads a full export, with the columns for the note type, the deck, the tags and the id", () => {
    const { cards, issues, skipped, media } = parseCards(exported("notes-full"));
    expect(cards).toEqual([
      ...LIST,
      // "Basic (and reversed card)" makes two cards in Anki, so it does here.
      { front: "dog", back: "a pet that barks" },
      { front: "a pet that barks", back: "dog" },
      { front: "cat", back: "a pet that purrs" },
      { front: "a pet that purrs", back: "cat" },
      // "Basic (optional reversed card)": the third field ("y") switches the second card on, and is not a note.
      { front: "house", back: "a building to live in" },
      { front: "a building to live in", back: "house" },
      { front: "tree", back: "a tall plant" },
      { front: "Spell the colour of grass", back: "green" },
      // A note type of the teacher's own: the third field is the note, the fourth (a sound) is nothing in text.
      { front: "ubiquitous", back: "found everywhere", extra: "Phones are ubiquitous." },
      { front: "brief", back: "short" },
      { front: "give up", back: "stop trying" },
    ]);
    expect(skipped).toBe(4);
    // The line numbers are those of the file, whose first six lines are the header.
    expect(issues.map((i) => [i.line, i.kind])).toEqual([
      [13, "no-back"],
      [14, "duplicate"],
      [15, "no-back"],
      [16, "too-long"],
    ]);
    expect(media).toEqual({ images: 2, sounds: 2 });
  });

  it("reads an export of the deck and fields only", () => {
    const { cards, skipped } = parseCards(exported("notes-deck"));
    expect(cards.slice(0, 8)).toEqual(LIST);
    expect(cards).toHaveLength(16);
    expect(skipped).toBe(4);
  });

  it("reads an export without HTML, which Anki has already flattened, and leaves the text alone", () => {
    const { cards, skipped, media } = parseCards(exported("notes-plain"));
    expect(cards.slice(0, 5)).toEqual([
      { front: "go", back: "went, gone" },
      { front: "see", back: "saw seen" },
      // No tag, no entity: what was `&lt;` is a plain "<" that must stay.
      { front: "take & bring", back: "took < brought  (irregular)" },
      { front: "give", back: "gave given" },
      { front: "heart", back: "the organ" },
    ]);
    expect(cards).toHaveLength(16);
    expect(skipped).toBe(4);
    expect(media).toEqual({ images: 0, sounds: 0 });
  });

  it("follows the separator the file names", () => {
    for (const [name, mark] of [["comma", ","], ["semicolon", ";"], ["pipe", "|"], ["colon", ":"], ["space", " "], ["Tab", "\t"], ["#", "#"]] as const) {
      const header = `#separator:${name}\n#html:false\n`;
      const { cards } = parseCards(`${header}a${mark}b${mark}c\nd${mark}e`);
      expect(cards, name).toEqual([{ front: "a", back: "b", extra: "c" }, { front: "d", back: "e" }]);
    }
  });

  it("reads quoted fields: separators, quotes and line breaks inside them", () => {
    const { cards, issues } = parseCards(['#separator:comma', '#html:false', '"Hello, world",привет', '"line one', 'line two","back ""quoted"""', 'plain,"also, quoted"'].join("\n"));
    expect(issues).toEqual([]);
    expect(cards).toEqual([
      { front: "Hello, world", back: "привет" },
      { front: "line one\nline two", back: 'back "quoted"' },
      { front: "plain", back: "also, quoted" },
    ]);
  });

  it("numbers the lines of a record that runs over several, for the report", () => {
    const { issues } = parseCards("#separator:tab\n#html:false\n\"one\nof\nthree\"\tfine\nbad line only\n");
    expect(issues).toEqual([{ line: 6, kind: "no-back", excerpt: "bad line only" }]);
  });

  it("takes a quote in the middle of the text as a quote, and an unbalanced one as text", () => {
    const { cards } = parseCards('#separator:tab\n#html:false\n"Hello" he said\tпривет\n"abc\tdef\n5" tall\t5 inches');
    expect(cards).toEqual([
      { front: '"Hello" he said', back: "привет" },
      { front: '"abc', back: "def" },
      { front: '5" tall', back: "5 inches" },
    ]);
  });

  it("makes HTML plain where the file says it is HTML, and only then", () => {
    const html = parseCards("#separator:tab\n#html:true\n<b>H</b><sub>2</sub>O\twater&nbsp;is<br>wet &amp; clear");
    expect(html.cards).toEqual([{ front: "H₂O", back: "water is\nwet & clear" }]);
    const text = parseCards("#separator:tab\n#html:false\n<b>x</b>\t1 < 2 &amp; 3 > 2");
    expect(text.cards).toEqual([{ front: "<b>x</b>", back: "1 < 2 &amp; 3 > 2" }]);
  });

  it("makes a card of each gap of a cloze note", () => {
    const row = "g1\tCloze\tBiology\tThe {{c1::mitochondrion}} is the powerhouse of the {{c2::cell::part}}.\tp. 12\tbio";
    const { cards } = parseCards(`#separator:tab\n#html:true\n#guid column:1\n#notetype column:2\n#deck column:3\n#tags column:6\n${row}`);
    expect(cards).toEqual([
      { front: "The […] is the powerhouse of the cell.", back: "mitochondrion", extra: "The mitochondrion is the powerhouse of the cell.\np. 12" },
      { front: "The mitochondrion is the powerhouse of the [part].", back: "cell", extra: "The mitochondrion is the powerhouse of the cell.\np. 12" },
    ]);
    // The same with no header: the text itself says it is a cloze.
    expect(parseCards("{{c1::DNA}} is copied before {{c1::mitosis}}.").cards).toEqual([{ front: "[…] is copied before […].", back: "DNA; mitosis", extra: "DNA is copied before mitosis." }]);
    expect(parseCards("Water boils at {{c1::100}} degrees\tat sea level").cards).toEqual([
      { front: "Water boils at […] degrees", back: "100", extra: "Water boils at 100 degrees\nat sea level" },
    ]);
  });

  it("ignores a byte order mark, other line endings and the header lines that describe what it does not need", () => {
    const { cards, issues } = parseCards("\uFEFF#separator:tab\r\n#columns:Front\tBack\r\n#deck:Default\r\n#tags:a b\r\n\r\na\tb\r\nc\td\r\n");
    expect(issues).toEqual([]);
    expect(cards).toEqual([{ front: "a", back: "b" }, { front: "c", back: "d" }]);
    expect(parseCards("#separator:tab\n#html:true\n").cards).toEqual([]);
  });

  it("takes a header only at the top, and only the lines Anki writes: any other line that begins with # is a card", () => {
    expect(parseCards("#hashtag | a mark for topics\n# a comment | is a card, too").cards).toEqual([
      { front: "#hashtag", back: "a mark for topics" },
      { front: "# a comment", back: "is a card, too" },
    ]);
    expect(parseCards("#html is a language: yes | a markup language").cards).toEqual([{ front: "#html is a language: yes", back: "a markup language" }]);
    expect(parseCards("x | y\n#separator:tab").issues).toEqual([{ line: 2, kind: "no-separator", excerpt: "#separator:tab" }]);
  });

  it("takes the note type from the header when it gives one for the whole file", () => {
    const { cards } = parseCards("#separator:tab\n#html:false\n#notetype:Basic (and reversed card)\nq\ta");
    expect(cards).toEqual([{ front: "q", back: "a" }, { front: "a", back: "q" }]);
  });

  it("reads a comma-separated file, but commas in a file that has other separators are only text", () => {
    expect(parseCards('apple,яблоко\n"to be, or not",быть\nbook,китоб,noun').cards).toEqual([
      { front: "apple", back: "яблоко" },
      { front: "to be, or not", back: "быть" },
      { front: "book", back: "китоб", extra: "noun" },
    ]);
    expect(parseCards("Hello, world | привет, мир").cards).toEqual([{ front: "Hello, world", back: "привет, мир" }]);
    expect(parseCards("Hello world").issues).toEqual([{ line: 1, kind: "no-separator", excerpt: "Hello world" }]);
  });

  it("is quick on text that is made to be slow", () => {
    const started = Date.now();
    const n = 40_000;
    for (const evil of ['"a,'.repeat(n), '"'.repeat(n), '"\n'.repeat(n), ',"x'.repeat(n), '""",'.repeat(n)]) {
      parseCards(`#separator:comma\n${evil}`);
      parseCards(evil);
    }
    expect(Date.now() - started).toBeLessThan(5000);
  });
});
