import { describe, expect, it } from "vitest";
import { hiddenByCloze, isEmpty, renderTemplate, type RenderContext } from "./template";

function context(fields: Record<string, string>, more: Partial<RenderContext> = {}): RenderContext {
  return { side: "front", field: (name) => fields[name], special: {}, found: { hints: [], cloze: [] }, ...more };
}
const render = (template: string, fields: Record<string, string>, more?: Partial<RenderContext>) => renderTemplate(template, context(fields, more));

describe("renderTemplate", () => {
  it("fills in fields and keeps the rest of the template", () => {
    expect(render("<h1>{{Front}}</h1> {{ Back }}", { Front: "go", Back: "went" })).toBe("<h1>go</h1> went");
    expect(render("{{Missing}}|", {})).toBe("|");
  });

  it("shows a section only when its field has text, and the other kind only when it has none", () => {
    const t = "{{#Example}}<i>{{Example}}</i>{{/Example}}{{^Example}}(none){{/Example}}";
    expect(render(t, { Example: "text" })).toBe("<i>text</i>");
    expect(render(t, { Example: "" })).toBe("(none)");
    expect(render(t, { Example: " <br> <div></div>\u200b" })).toBe("(none)");
    expect(render(t, {})).toBe("(none)");
    expect(isEmpty("<br/>")).toBe(true);
    expect(isEmpty("<b></b>")).toBe(false);
  });

  it("nests sections", () => {
    const t = "{{#A}}a{{#B}}b{{/B}}{{^B}}-{{/B}}{{/A}}";
    expect(render(t, { A: "1", B: "1" })).toBe("ab");
    expect(render(t, { A: "1", B: "" })).toBe("a-");
    expect(render(t, { A: "", B: "1" })).toBe("");
  });

  it("ignores comments and is lenient about sections that are not closed or closed twice", () => {
    expect(render("a{{! a note }}b", {})).toBe("ab");
    expect(render("{{#A}}x", { A: "1" })).toBe("x");
    expect(render("x{{/A}}{{/B}}y", {})).toBe("xy");
  });

  it("fills in what Anki fills in itself, such as the question on the back", () => {
    expect(render("{{FrontSide}}<hr id=answer>{{Back}}", { Back: "b" }, { side: "back", special: { FrontSide: "question" } })).toBe("question<hr id=answer>b");
    expect(render("{{Tags}}|{{Type}}|{{Deck}}|{{Subdeck}}|{{Card}}", {}, { special: { Tags: "t1 t2", Type: "Basic", Deck: "A::B", Subdeck: "B", Card: "Card 1" } })).toBe("t1 t2|Basic|A::B|B|Card 1");
    // A field of the note wins over a special name.
    expect(render("{{Type}}", { Type: "mine" }, { special: { Type: "Basic" } })).toBe("mine");
  });

  it("applies filters from the field outwards", () => {
    expect(render("{{text:Front}}", { Front: "<b>a &amp; b</b>" })).toBe("a &amp; b");
    expect(render("{{text:Front}}", { Front: "a<br>b" })).toBe("a<br>b");
    expect(render("{{unknown:Front}}", { Front: "<b>x</b>" })).toBe("<b>x</b>");
    expect(render("{{tts en_US:Front}}x", { Front: "say" })).toBe("x");
  });

  it("keeps a hint for the note instead of showing it", () => {
    const ctx = context({ Extra: "a clue", Empty: "" });
    expect(renderTemplate("Q {{hint:Extra}}{{hint:Empty}}", ctx)).toBe("Q ");
    expect(ctx.found.hints).toEqual(["a clue"]);
  });

  it("leaves the box to type in out of the question and the right answer in the answer", () => {
    expect(render("{{Front}}\n{{type:Back}}", { Front: "q", Back: "right" })).toBe("q\n");
    expect(render("{{type:Back}}", { Back: "right" }, { side: "back" })).toBe("right");
  });

  it("makes cloze questions and answers, and remembers which fields it ran through", () => {
    const fields = { Text: "{{c1::a}} and {{c2::b}}", Extra: "e" };
    const front = context(fields, { cloze: 1 });
    expect(renderTemplate("{{cloze:Text}}", front)).toBe("[…] and b");
    expect(hiddenByCloze(front.found.cloze, 1)).toEqual(["a"]);
    expect(renderTemplate("{{cloze:Text}}<br>{{Extra}}", context(fields, { cloze: 2, side: "back" }))).toBe("a and b<br>e");
    expect(renderTemplate("{{type:cloze:Text}}", context(fields, { cloze: 1 }))).toBe("");
    expect(renderTemplate("{{type:cloze:Text}}", context(fields, { cloze: 1, side: "back" }))).toBe("a and b");
    // On a note type that is not a cloze one the filter has nothing to do.
    expect(render("{{cloze:Text}}", fields)).toBe("{{c1::a}} and {{c2::b}}");
  });

  it("does not run out of stack on sections nested without end", () => {
    expect(() => render("{{#A}}".repeat(100_000), { A: "1" })).not.toThrow();
  });
});
