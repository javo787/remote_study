import { describe, expect, it } from "vitest";
import { DECK_LIMITS } from "@/lib/srs/types";
import { convertCollection, listDecks, MAX_CARDS } from "./convert";
import type { AnkiCard, AnkiCollection, AnkiNote, AnkiNotetype } from "./package";

/** A collection made of plain data, for the cases the real files do not have. */
function collection(parts: { decks?: Array<[string, string]>; types: AnkiNotetype[]; notes: Array<Partial<AnkiNote> & Pick<AnkiNote, "id" | "type" | "fields">>; cards: AnkiCard[] }): AnkiCollection {
  const notes = parts.notes.map((n) => ({ tags: "", ...n }));
  return {
    decks: new Map((parts.decks ?? [["1", "Default"]]).map(([id, name]) => [id, { id, name }])),
    notetypes: new Map(parts.types.map((t) => [t.id, t])),
    cards: parts.cards,
    *notes(wanted) {
      for (const note of notes) if (wanted.has(note.id)) yield note;
    },
  };
}

const basic = (extra: Partial<AnkiNotetype["templates"][number]> = {}): AnkiNotetype => ({
  id: "t1",
  name: "Basic",
  cloze: false,
  fields: ["Front", "Back"],
  templates: [{ name: "Card 1", front: "{{Front}}", back: "{{FrontSide}}<hr id=answer>{{Back}}", ...extra }],
});

const cloze: AnkiNotetype = {
  id: "t2",
  name: "Cloze",
  cloze: true,
  fields: ["Text", "Back Extra"],
  templates: [{ name: "Cloze", front: "{{cloze:Text}}", back: "{{cloze:Text}}<br>\n{{Back Extra}}" }],
};

const one = (type: AnkiNotetype, fields: string[], ord = 0, deck = "1") => collection({ types: [type], notes: [{ id: "n1", type: type.id, fields }], cards: [{ nid: "n1", deck, ord }] });
const cards = (c: AnkiCollection) => convertCollection(c, null);

describe("convertCollection", () => {
  it("makes the back of a card of what follows the line, or of the whole template without the question", () => {
    expect(cards(one(basic(), ["q", "a"])).cards).toEqual([{ front: "q", back: "a" }]);
    expect(cards(one(basic({ back: "{{FrontSide}}<br><br>{{Back}}" }), ["q", "a"])).cards).toEqual([{ front: "q", back: "a" }]);
    expect(cards(one(basic({ back: "{{Back}}" }), ["q", "a"])).cards).toEqual([{ front: "q", back: "a" }]);
    expect(cards(one(basic({ back: "{{Front}}<hr id='answer'>{{Back}}" }), ["q", "a"])).cards).toEqual([{ front: "q", back: "a" }]);
    expect(cards(one(basic({ back: '{{FrontSide}}\n\n<hr ID="answer" />\n\n{{Back}}' }), ["q", "a"])).cards).toEqual([{ front: "q", back: "a" }]);
  });

  it("gives a card the note's own text only, not what the template adds around it", () => {
    const c = cards(one(basic({ front: "<div class=big>{{Front}}</div><!-- note -->", back: "{{FrontSide}}<hr id=answer><b>{{Back}}</b>" }), ["<i>q</i>", "<u>a</u>"]));
    expect(c.cards).toEqual([{ front: "q", back: "a" }]);
  });

  it("fills in the names Anki fills in", () => {
    const type = basic({ front: "{{Front}} ({{Type}}/{{Card}}/{{Deck}}/{{Subdeck}}/{{Tags}})" });
    const c = collection({ decks: [["9", "Bio::Cells"]], types: [type], notes: [{ id: "n1", type: "t1", fields: ["q", "a"], tags: "x y" }], cards: [{ nid: "n1", deck: "9", ord: 0 }] });
    expect(cards(c).cards[0]!.front).toBe("q (Basic/Card 1/Bio::Cells/Cells/x y)");
  });

  it("puts the hints of a card into its note, unless the back already shows them", () => {
    const type: AnkiNotetype = { ...basic({ front: "{{Front}}{{hint:Clue}}", back: "{{FrontSide}}<hr id=answer>{{Back}}" }), fields: ["Front", "Back", "Clue"] };
    expect(cards(one(type, ["q", "a", "think of water"])).cards).toEqual([{ front: "q", back: "a", extra: "think of water" }]);
    expect(cards(one(type, ["q", "a (think of water)", "think of water"])).cards).toEqual([{ front: "q", back: "a (think of water)" }]);
  });

  it("turns a cloze card into the sentence with a gap, what fits in it, and the whole sentence as the note", () => {
    const type = cloze;
    const c = collection({
      types: [type],
      notes: [{ id: "n1", type: "t2", fields: ["{{c1::Paris}} is the capital of {{c2::France::country}}.", "Europe"] }],
      cards: [
        { nid: "n1", deck: "1", ord: 0 },
        { nid: "n1", deck: "1", ord: 1 },
        { nid: "n1", deck: "1", ord: 2 },
      ],
    });
    const result = cards(c);
    expect(result.cards).toEqual([
      { front: "[…] is the capital of France.", back: "Paris", extra: "Paris is the capital of France.\nEurope" },
      { front: "Paris is the capital of [country].", back: "France", extra: "Paris is the capital of France.\nEurope" },
    ]);
    // There is no third cloze: that card has nothing to ask.
    expect(result.left.empty).toBe(1);
  });

  it("leaves Image Occlusion cards out: they are a picture and nothing else", () => {
    const type: AnkiNotetype = { ...cloze, name: "Image Occlusion", fields: ["Occlusion", "Image", "Header", "Back Extra"], templates: [{ name: "Cloze", front: "{{cloze:Occlusion}}", back: "{{cloze:Occlusion}}" }] };
    const c = one(type, ["{{c1::image-occlusion:rect:left=.1:top=.2:width=.3:height=.4}}", '<img src="map.png">', "Map", ""]);
    expect(cards(c)).toMatchObject({ cards: [], found: 1, left: { unsupported: 1 } });
  });

  it("leaves out what it cannot make a card of, and says how many", () => {
    const missingTemplate = collection({ types: [basic()], notes: [{ id: "n1", type: "t1", fields: ["q", "a"] }], cards: [{ nid: "n1", deck: "1", ord: 3 }] });
    expect(cards(missingTemplate).left.unsupported).toBe(1);
    const missingType = collection({ types: [], notes: [{ id: "n1", type: "gone", fields: ["q", "a"] }], cards: [{ nid: "n1", deck: "1", ord: 0 }] });
    expect(cards(missingType).left.unsupported).toBe(1);
    const missingNote = collection({ types: [basic()], notes: [], cards: [{ nid: "nobody", deck: "1", ord: 0 }] });
    expect(cards(missingNote)).toMatchObject({ found: 1, cards: [], left: { unsupported: 1 } });
  });

  it("counts empty, too long and repeated cards apart, and compares repeats without regard to case or spacing", () => {
    const c = collection({
      types: [basic()],
      notes: [
        { id: "a", type: "t1", fields: ["Same", "Thing"] },
        { id: "b", type: "t1", fields: ["same ", "  thing"] },
        { id: "c", type: "t1", fields: ["", "no question"] },
        { id: "d", type: "t1", fields: ["q".repeat(DECK_LIMITS.front + 1), "a"] },
        { id: "e", type: "t1", fields: ["q", "a".repeat(DECK_LIMITS.back + 1)] },
        { id: "f", type: "t1", fields: ["q".repeat(DECK_LIMITS.front), "a".repeat(DECK_LIMITS.back)] },
      ],
      cards: ["a", "b", "c", "d", "e", "f"].map((nid) => ({ nid, deck: "1", ord: 0 })),
    });
    const result = cards(c);
    expect(result.cards.map((card) => card.front.length)).toEqual([4, DECK_LIMITS.front]);
    expect(result.left).toEqual({ empty: 1, tooLong: 2, duplicate: 1, unsupported: 0 });
  });

  it("drops a note that is too long or says nothing new, and keeps the card", () => {
    const long = "x".repeat(DECK_LIMITS.extra + 1);
    const type: AnkiNotetype = { ...cloze, templates: [{ name: "Cloze", front: "{{cloze:Text}}", back: "{{cloze:Text}}<br>{{Back Extra}}" }] };
    expect(cards(one(type, ["{{c1::a}}", long])).cards).toEqual([{ front: "[…]", back: "a" }]);
    // The whole text is the cloze itself: the note would only repeat the answer.
    expect(cards(one(type, ["{{c1::a}}", ""])).cards).toEqual([{ front: "[…]", back: "a" }]);
  });

  it("counts the pictures and sounds of a note once, however many cards it makes", () => {
    const type: AnkiNotetype = {
      id: "t3",
      name: "Both ways",
      cloze: false,
      fields: ["Front", "Back"],
      templates: [
        { name: "A", front: "{{Front}}", back: "{{FrontSide}}<hr id=answer>{{Back}}" },
        { name: "B", front: "{{Back}}", back: "{{FrontSide}}<hr id=answer>{{Front}}" },
      ],
    };
    const c = collection({
      types: [type],
      notes: [{ id: "n1", type: "t3", fields: ['q <img src="a.jpg"> [sound:a.mp3]', 'a <img src="b.jpg">'] }],
      cards: [
        { nid: "n1", deck: "1", ord: 0 },
        { nid: "n1", deck: "1", ord: 1 },
      ],
    });
    expect(cards(c).media).toEqual({ images: 2, sounds: 1 });
  });

  it("looks at one deck and what is inside it, not at another deck that starts with the same letters", () => {
    const c = collection({
      decks: [
        ["1", "Bio"],
        ["2", "Bio::Cells"],
        ["3", "Biology"],
        ["4", "Био::Клетки"],
      ],
      types: [basic()],
      notes: ["a", "b", "c", "d"].map((id) => ({ id, type: "t1", fields: [`q ${id}`, `a ${id}`] })),
      cards: [
        { nid: "a", deck: "1", ord: 0 },
        { nid: "b", deck: "2", ord: 0 },
        { nid: "c", deck: "3", ord: 0 },
        { nid: "d", deck: "4", ord: 0 },
      ],
    });
    expect(listDecks(c).map((d) => [d.name, d.cards])).toEqual([
      ["Bio", 2],
      ["Bio::Cells", 1],
      ["Biology", 1],
      ["Био::Клетки", 1],
    ]);
    expect(convertCollection(c, "1").cards.map((card) => card.front)).toEqual(["q a", "q b"]);
    expect(convertCollection(c, "2").cards.map((card) => card.front)).toEqual(["q b"]);
    expect(convertCollection(c, "3").cards.map((card) => card.front)).toEqual(["q c"]);
    expect(cards(c).found).toBe(4);
  });

  it("offers a parent deck that holds nothing itself when a deck below it has cards", () => {
    const c = collection({ decks: [["1", "A"], ["2", "A::B"], ["3", "A::B::C"]], types: [basic()], notes: [{ id: "n", type: "t1", fields: ["q", "a"] }], cards: [{ nid: "n", deck: "3", ord: 0 }] });
    expect(listDecks(c).map((d) => [d.name, d.cards])).toEqual([["A", 1], ["A::B", 1], ["A::B::C", 1]]);
  });

  it("does not try to read more cards than a deck here could ever hold", () => {
    const many = Array.from({ length: MAX_CARDS + 1 }, (_, i) => ({ nid: `n${i}`, deck: i < 5 ? "2" : "1", ord: 0 }));
    const c = collection({ decks: [["1", "Big"], ["2", "Small"]], types: [basic()], notes: many.map((card) => ({ id: card.nid, type: "t1", fields: ["q " + card.nid, "a"] })), cards: many });
    const everything = convertCollection(c, null);
    expect(everything).toMatchObject({ tooMany: true, found: MAX_CARDS + 1, cards: [] });
    expect(convertCollection(c, "2")).toMatchObject({ tooMany: false, found: 5 });
    expect(convertCollection(c, "2").cards).toHaveLength(5);
  });
});
