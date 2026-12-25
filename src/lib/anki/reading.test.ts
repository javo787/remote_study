import { describe, expect, it } from "vitest";
import { parseStyles } from "./css";
import { htmlToText, type Reading } from "./text";

/** The text of `html` as a card of a note type with this CSS shows it. */
const read = (html: string, css = "", more: Partial<Reading> = {}) => htmlToText(html, { styles: parseStyles(css), ...more });
const text = (html: string, css = "") => read(html, css).text;

const TWICE = ".badge .gr{display:none} .ruletext .gl{display:none}";
const group = '<span class="gl">1 · Regular</span><span class="gr">The stem does not change.</span>';

describe("htmlToText read with the styles of a note type", () => {
  describe("what is hidden", () => {
    it("leaves out what `display: none` hides", () => {
      expect(text('<span class="gl">A</span> <span class="gr">B</span>', ".gr{display:none}")).toBe("A");
      // A hidden block has no box at all, so what is around it is one line, as in a browser.
      expect(text('a<div class="x">b<div>c</div></div>d', ".x{display:none}")).toBe("ad");
      expect(text('<span class="x">a</span>b', "span{display:none}")).toBe("b");
    });

    it("keeps the half of a field that each place shows, when the template prints it twice", () => {
      expect(text(`<div class="badge">${group}</div><div class="ruletext">${group}</div>`, TWICE)).toBe("1 · Regular\nThe stem does not change.");
      // Without the CSS both halves show twice, and run together.
      expect(htmlToText(`<div class="badge">${group}</div><div class="ruletext">${group}</div>`).text).toBe("1 · RegularThe stem does not change.\n1 · RegularThe stem does not change.");
    });

    it("hides what a style attribute or the `hidden` attribute hides", () => {
      expect(text('a<span style="color:red; display:none">b</span>c')).toBe("ac");
      expect(text("a<span hidden>b</span>c")).toBe("ac");
      expect(text("a<span HIDDEN=hidden>b</span>c")).toBe("ac");
      expect(text('a<span title="not hidden here">b</span>c')).toBe("abc");
      expect(text('a<span class="hidden">b</span>c')).toBe("abc");
    });

    it("lets a later rule show again what an earlier one hid", () => {
      expect(text('<span class="x show">a</span><span class="x">b</span>', ".x{display:none} .x.show{display:inline}")).toBe("a");
    });

    it("sees the page the way Anki builds it", () => {
      expect(text('<span class="x">a</span>b', ".card .x{display:none}")).toBe("b");
      expect(text('<span class="x">a</span>b', ".card2 .x{display:none}")).toBe("ab");
      expect(read('<span class="x">a</span>b', ".card2 .x{display:none}", { body: ["card", "card2"] }).text).toBe("b");
    });

    it("counts no picture and no sound in what is not shown", () => {
      const result = read('<img src="a.jpg"><span class="x"><img src="b.jpg"><audio src="a.mp3"></audio><video src="a.mp4"></video></span><audio src="b.mp3"></audio>', ".x{display:none}");
      expect(result.images).toBe(1);
      expect(result.sounds).toBe(1);
    });

    it("ends where the hidden element ends, even if what is inside it was not closed", () => {
      expect(text('a<div class="x">b<b>c</div>d', ".x{display:none}")).toBe("ad");
      expect(text('<div><span class="x">a</div>b', ".x{display:none}")).toBe("b");
      // Never closed: it goes on to the end, as in a browser.
      expect(text('a<span class="x">b', ".x{display:none}")).toBe("a");
    });

    it("does not let a hidden list item or table cell leave anything behind", () => {
      expect(text('<ul><li>a</li><li class="x">b</li><li>c</li></ul>', ".x{display:none}")).toBe("• a\n• c");
      expect(text('<table><tr><td>a</td><td class="x">b</td><td>c</td></tr></table>', ".x{display:none}")).toBe("a | c");
      expect(text("a<br><span hidden><br><br></span>b")).toBe("a\nb");
    });
  });

  describe("what is side by side", () => {
    const ROW = ".row{display:flex}";

    it("keeps the pieces of a row apart", () => {
      expect(text('<div class="row"><span>ich</span><span>mache</span></div>', ROW)).toBe("ich mache");
      expect(text('<div class="row">ich<span>mache</span></div>', ROW)).toBe("ich mache");
      expect(text('<div class="row"><span>ich</span>mache</div>', ROW)).toBe("ich mache");
      expect(text('<div class="row"><b>a</b><i>b</i><u>c</u></div>', ".row{display:grid}")).toBe("a b c");
      expect(text('<span class="row"><b>a</b><i>b</i></span>', ".row{display:inline-flex}")).toBe("a b");
      // Without the CSS they are one word, which is what the HTML says.
      expect(htmlToText('<div class="row"><span>ich</span><span>mache</span></div>').text).toBe("ichmache");
    });

    it("reads a table of rows as lines", () => {
      const html = '<div class="cols"><div class="col"><div class="title">Singular</div><div class="row"><span>ich</span><span>mache</span></div><div class="row"><span>du</span><span>machst</span></div></div></div>';
      expect(text(html, `${ROW} .cols{display:flex}`)).toBe("Singular\nich mache\ndu machst");
    });

    it("separates the tokens of a formula", () => {
      const formula = '<div class="formula"><span class="tok">S</span><span class="plus">+</span><span class="tok">verb</span><span class="plus">+</span><span class="tok">Obj</span></div>';
      expect(text(formula, ".formula{display:flex;gap:6px}")).toBe("S + verb + Obj");
    });

    it("does not put a word that is only coloured in parts apart", () => {
      expect(text('<span class="pre">an</span>rufen <span class="pre">auf</span><b>stehen</b>', ROW)).toBe("anrufen aufstehen");
    });

    it("puts what is a block by its style on lines of its own", () => {
      expect(text("a<span class=b>b</span>c", ".b{display:block}")).toBe("a\nb\nc");
      expect(text("a<span class=b>b</span>c", ".b{display:inline-block}")).toBe("abc");
    });
  });

  describe("a gap to fill in", () => {
    const GAP = ".gap{display:inline-block;min-width:3.2em;border-bottom:2px dashed #94a3b8;margin:0 3px}";

    it("is an empty box with a line under it", () => {
      expect(text('Ich <span class="gap"></span> sehr gut Deutsch sprechen.', GAP)).toBe("Ich ____ sehr gut Deutsch sprechen.");
      expect(text('Ich <span class="gap"></span> dich später <span class="gap"></span>.', GAP)).toBe("Ich ____ dich später ____.");
      expect(text('<span class="gap"></span> ist er?', GAP)).toBe("____ ist er?");
      expect(text('Wo<span class="gap"> </span>?', GAP)).toBe("Wo____?");
      expect(text('Wo <span class="gap">&nbsp;&nbsp;</span> ist er?', GAP)).toBe("Wo ____ ist er?");
      expect(text('Ich <span class="gap"/> sehr', GAP)).toBe("Ich ____ sehr");
    });

    it("is not one when something is in it, or when no line is drawn", () => {
      expect(text('Ich <span class="gap">kann</span> sehr', GAP)).toBe("Ich kann sehr");
      expect(text('Ich <span class="gap"></span> sehr', ".gap{display:inline-block}")).toBe("Ich sehr");
      expect(text('Ich <span class="gap"></span> sehr', ".gap{border-bottom:1px solid}")).toBe("Ich sehr");
      expect(text('Ich <span class="gap"></span> sehr', "")).toBe("Ich sehr");
      expect(text('Ich <span class="gap"></span> sehr', ".gap{display:inline-block;border-bottom:none}")).toBe("Ich sehr");
    });

    it("is not drawn when it is hidden", () => {
      expect(text('Ich <span class="gap"></span> sehr', `${GAP} .gap{display:none}`)).toBe("Ich sehr");
    });
  });

  describe("what is kept behind a tap", () => {
    it("is not part of the text but a clue: the title, then what is under it", () => {
      const result = read("a<details><summary>Rule</summary>The stem stays.</details>b");
      expect(result.text).toBe("a\nb");
      expect(result.details).toEqual(["Rule", "The stem stays."]);
    });

    it("sorts out the twin fields of a template: the badge says the title, the rule is the clue", () => {
      const html = `<details class="rule"><summary class="badge">${group}</summary><div class="ruletext">${group}</div></details><div class="inf">machen</div>`;
      const result = read(html, TWICE);
      expect(result.text).toBe("machen");
      expect(result.details).toEqual(["1 · Regular", "The stem does not change."]);
    });

    it("has no clue when there is none", () => {
      expect(read("a<br>b").details).toEqual([]);
      expect(read("<details><summary>Only a title</summary></details>x").details).toEqual(["Only a title"]);
      expect(read("<details>Only text</details>x").details).toEqual(["Only text"]);
      expect(read("<details></details>x").details).toEqual([]);
    });

    it("is more than one when there are several", () => {
      expect(read("<details><summary>a</summary>b</details>c<details><summary>d</summary>e</details>").details).toEqual(["a", "b", "d", "e"]);
    });

    it("keeps one that is open, since it is on the card", () => {
      const result = read("a<details open><summary>Rule</summary>The stem stays.</details>b");
      expect(result.text).toBe("a\nRule\nThe stem stays.\nb");
      expect(result.details).toEqual([]);
      expect(read("<details OPEN=open>x</details>").text).toBe("x");
    });

    it("has what is inside it, another <details> too, in the one clue", () => {
      const result = read("<details><summary>T</summary>x<details><summary>U</summary>y</details></details>z");
      expect(result.text).toBe("z");
      expect(result.details).toEqual(["T", "x\nU\ny"]);
    });

    it("is ended where it ends, and at the end of the text if it was not", () => {
      const result = read("a<details><summary>T</summary>body");
      expect(result.text).toBe("a");
      expect(result.details).toEqual(["T", "body"]);
      const result2 = read("a<details><summary>T");
      expect(result2.text).toBe("a");
      expect(result2.details).toEqual(["T"]);
      expect(read("a</details>b</summary>c").text).toBe("a\nb\nc");
    });

    it("hides nothing from the text that comes after it, and counts the pictures in it as shown", () => {
      expect(read('<details><summary>T</summary><img src="a.jpg">x</details><img src="b.jpg">').images).toBe(2);
    });

    it("is nothing when it is hidden", () => {
      const result = read('<div class="x"><details><summary>T</summary>body</details></div>a', ".x{display:none}");
      expect(result.text).toBe("a");
      expect(result.details).toEqual([]);
    });

    it("is kept on the text as it was when no styles are given: a text export has no clue to move", () => {
      const result = htmlToText("a<details><summary>T</summary>body</details>b");
      expect(result.text).toBe("a\nT\nbody\nb");
      expect(result.details).toBeUndefined();
    });
  });

  describe("without much to go on", () => {
    it("reads text with no HTML as it is, and leaves out the things that are not text", () => {
      expect(read("Salom, dunyo!").text).toBe("Salom, dunyo!");
      expect(read("a<script>alert(1)</script>b<style>.x{display:none}</style>c").text).toBe("abc");
      expect(read("[sound:a.mp3]x").sounds).toBe(1);
      expect(read("").text).toBe("");
    });

    it("gives the same text as without styles when there is nothing in the CSS to change it", () => {
      const html = '<div class="a">one<br>two</div><ul><li>x</li></ul><b>bold</b> <i>it</i> H<sub>2</sub>O<table><tr><td>a</td><td>b</td></tr></table>';
      expect(read(html).text).toBe(htmlToText(html).text);
    });

    it("ignores a closing tag that closes nothing, and a tag that is not one", () => {
      expect(text("a</span>b</i>c")).toBe("abc");
      expect(text("a</div>b")).toBe("a\nb");
      expect(text("1 < 2 and <b>x</b>")).toBe("1 < 2 and x");
    });
  });

  describe("text made to be slow", () => {
    it("reads what is nested too deep, or has too many elements, as it stands", () => {
      expect(text(`${"<div>".repeat(60)}deep`, ".x{display:none}")).toBe("deep");
      const many = Array.from({ length: 1100 }, () => '<span class="x">a</span>').join("") + "end";
      // The first thousand are looked at and hidden; the rest are not looked at any more.
      expect(text(many, ".x{display:none}")).toBe(`${"a".repeat(100)}end`);
      expect(read('<span class="x">a</span><span class="x">b</span><span class="x">c</span>', ".x{display:none}", { budget: { left: 2 } }).text).toBe("c");
    });

    it("gives back what was open when it gives up looking", () => {
      const html = `<details><summary>T</summary>body<span class="x">h</span>${"<i>".repeat(60)}more</details>`;
      const result = read(html, ".x{display:none}");
      // The clue is closed where it was when the looking stopped; what comes after is read as it stands.
      expect(result.details).toEqual(["T", "body"]);
      expect(result.text).toBe("more");
    });

    it("is quick", () => {
      const started = Date.now();
      const n = 150_000;
      const css = ".a{display:none} .b .a{display:none} .row{display:flex} .gap{display:inline-block;border-bottom:1px solid} .c > .d span.e{display:none}";
      const evil = [
        '<div class="a">'.repeat(n),
        '<span class="a"></span>'.repeat(n),
        '<details><summary class="b">'.repeat(n),
        "</div>".repeat(n),
        "<details>".repeat(n),
        "<summary>".repeat(n) + "</details>".repeat(n),
        '<div class="row">'.repeat(n),
        '<span class="gap">'.repeat(n),
        "<span hidden ".repeat(n),
        `<div class="${"a ".repeat(n)}">x</div>`,
        `<div style="${"display:none;".repeat(n)}">x</div>`,
        "<a ".repeat(n),
        "<br>".repeat(n),
      ];
      for (const html of evil) read(html, css, { budget: { left: 1_000_000 } });
      expect(Date.now() - started).toBeLessThan(5000);
    });
  });
});
