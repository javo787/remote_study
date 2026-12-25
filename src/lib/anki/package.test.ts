import { readFileSync } from "node:fs";
import { zstdDecompressSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import expected from "./__fixtures__/sqlite/expected.json";
import { digestOf } from "./digest-fixture";
import { AnkiError, convertCollection, listDecks, memorySource, openPackage, MAX_COLLECTION_BYTES } from "./index";
import { SqliteFile } from "./sqlite";
import { openZip } from "./zip";
import { makeZip } from "./zip-fixture";

/**
 * `latest.apkg` and `legacy.apkg` were exported by Anki 26.11 itself (its own Python library, from invented notes), the
 * first the default way and the second with "Support older Anki versions" ticked: two different databases, one zstd
 * compressed with its note types in tables, one with them as JSON. See __fixtures__/README.md.
 */
const fixture = (name: string) => new Uint8Array(readFileSync(new URL(`./__fixtures__/${name}.apkg`, import.meta.url)));
const open = (name: string) => openPackage(memorySource(fixture(name)));

const EVERYTHING = [
  { front: "go", back: "went, gone" },
  { front: "see", back: "saw\nseen" },
  { front: "take & bring", back: "took < brought (irregular)" },
  { front: "give", back: "gave\ngiven" },
  { front: "heart", back: "the organ" },
  { front: "hello", back: "a greeting" },
  { front: "list", back: "• one\n• two" },
  { front: "tajik: салом", back: "привет — hello" },
  { front: "dog", back: "a pet that barks" },
  { front: "a pet that barks", back: "dog" },
  { front: "cat", back: "a pet that purrs" },
  { front: "a pet that purrs", back: "cat" },
  { front: "house", back: "a building to live in" },
  { front: "a building to live in", back: "house" },
  { front: "tree", back: "a tall plant" },
  { front: "Spell the colour of grass", back: "green" },
  {
    front: "The mitochondrion is the powerhouse of the [part of an organism].",
    back: "cell",
    extra: "The mitochondrion is the powerhouse of the cell.\nTextbook p. 12",
  },
  { front: "The […] is the powerhouse of the cell.", back: "mitochondrion", extra: "The mitochondrion is the powerhouse of the cell.\nTextbook p. 12" },
  { front: "[…] is copied before […].", back: "DNA; mitosis", extra: "DNA is copied before mitosis." },
  { front: "Water boils at […] degrees.", back: "100", extra: "Water boils at 100 degrees." },
  { front: "ubiquitous", back: "found everywhere\nPhones are ubiquitous." },
  { front: "found everywhere", back: "ubiquitous" },
  { front: "brief", back: "short" },
  { front: "give up", back: "stop trying" },
];

for (const name of ["latest", "legacy"]) {
  describe(`the ${name} package`, () => {
    it("lists the decks that have cards, with the cards of the decks inside them", async () => {
      const decks = listDecks(await open(name));
      expect(decks.map(({ name, cards }) => [name, cards])).toEqual([
        ["Biology", 4],
        ["English", 25],
        ["English::Nouns", 7],
        ["English::Spelling", 1],
        ["English::Verbs", 13],
        ["English::Verbs::Phrasal", 1],
        ["English::Words", 4],
      ]);
      // "Default" and "Empty deck" have nothing in them and are not offered.
      expect(decks.some((d) => /default|empty/i.test(d.name))).toBe(false);
    });

    it("holds a database that is read table by table exactly as SQLite reads it", async () => {
      const zip = await openZip(memorySource(fixture(name)), (entry) => entry.startsWith("collection."));
      const latest = name === "latest";
      const packed = await zip.read(latest ? "collection.anki21b" : "collection.anki21", MAX_COLLECTION_BYTES);
      const db = new SqliteFile(latest ? zstdDecompressSync(packed) : packed);
      const tables = expected.anki[`${name}.db` as "latest.db" | "legacy.db"];
      expect(Object.keys(tables).length).toBeGreaterThan(6);
      for (const [table, want] of Object.entries(tables)) expect(digestOf(db, table), table).toEqual(want);
    });

    it("reads the note types with their fields and templates", async () => {
      const types = [...(await open(name)).notetypes.values()].map((t) => ({ name: t.name, cloze: t.cloze, fields: t.fields, templates: t.templates.length }));
      expect(types).toEqual(
        expect.arrayContaining([
          { name: "Basic", cloze: false, fields: ["Front", "Back"], templates: 1 },
          { name: "Basic (and reversed card)", cloze: false, fields: ["Front", "Back"], templates: 2 },
          { name: "Basic (optional reversed card)", cloze: false, fields: ["Front", "Back", "Add Reverse"], templates: 2 },
          { name: "Cloze", cloze: true, fields: ["Text", "Back Extra"], templates: 1 },
          { name: "Vocabulary", cloze: false, fields: ["Word", "Meaning", "Example", "Audio"], templates: 2 },
        ]),
      );
    });

    it("reads the CSS of every note type", async () => {
      const types = [...(await open(name)).notetypes.values()];
      expect(types.length).toBeGreaterThan(4);
      // Anki gives every note type a stylesheet that starts with the `.card` rule.
      for (const type of types) expect(type.css, type.name).toContain(".card");
    });

    it("turns every card of the file into a card, the way Anki would show it", async () => {
      const result = convertCollection(await open(name), null);
      expect(result.cards).toEqual(EVERYTHING);
      expect(result.found).toBe(29);
      // "only an image" and "empty back" have no answer; the sound-only card of "brief" has no question.
      expect(result.left).toEqual({ empty: 3, tooLong: 1, duplicate: 1, unsupported: 0 });
      expect(result.media).toEqual({ images: 2, sounds: 2 });
      expect(result.tooMany).toBe(false);
    });

    it("takes one deck with the decks inside it", async () => {
      const collection = await open(name);
      const id = (deck: string) => listDecks(collection).find((d) => d.name === deck)!.id;

      const verbs = convertCollection(collection, id("English::Verbs"));
      expect(verbs.found).toBe(13);
      expect(verbs.cards.map((c) => c.front)).toEqual(["go", "see", "take & bring", "give", "heart", "hello", "list", "tajik: салом", "give up"]);
      expect(verbs.left).toEqual({ empty: 2, tooLong: 1, duplicate: 1, unsupported: 0 });
      expect(verbs.media).toEqual({ images: 2, sounds: 1 });

      expect(convertCollection(collection, id("English::Verbs::Phrasal")).cards).toEqual([{ front: "give up", back: "stop trying" }]);
      expect(convertCollection(collection, id("English::Nouns")).cards).toHaveLength(7);
      expect(convertCollection(collection, id("Biology")).cards).toHaveLength(4);
      expect(convertCollection(collection, id("English")).found).toBe(25);
      expect(convertCollection(collection, "no such deck")).toMatchObject({ found: 0, cards: [] });
    });
  });
}

describe("the two ways of writing a package", () => {
  it("give the same cards", async () => {
    expect(convertCollection(await open("legacy"), null)).toEqual(convertCollection(await open("latest"), null));
  });
});

describe("openPackage on what is not a package", () => {
  const rejected = async (bytes: Uint8Array) => {
    try {
      await openPackage(memorySource(bytes));
    } catch (error) {
      expect(error).toBeInstanceOf(AnkiError);
      return (error as AnkiError).code;
    }
    return "accepted";
  };
  const text = (s: string) => new TextEncoder().encode(s);

  it("says it is not one", async () => {
    expect(await rejected(text("front;back\nhello;salom\n"))).toBe("notPackage");
    expect(await rejected(makeZip([{ name: "photo.jpg", data: text("x") }]))).toBe("notPackage");
    expect(await rejected(makeZip([{ name: "collection.anki2", data: text("this is not a database, only text".repeat(40)) }]))).toBe("notPackage");
  });

  it("says it is damaged when the database inside is", async () => {
    expect(await rejected(makeZip([{ name: "collection.anki21b", data: text("not zstd at all") }]))).toBe("damaged");
  });

  it("says it is not a package when the file was cut short", async () => {
    const zip = fixture("legacy");
    expect(await rejected(zip.subarray(0, zip.length - 100))).toBe("notPackage");
  });
});
