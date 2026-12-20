import { describe, expect, it } from "vitest";
import { decodeEntities, escapeHtml, htmlToText } from "./text";

const text = (html: string) => htmlToText(html).text;

describe("htmlToText", () => {
  it("keeps line breaks the way a reader sees them", () => {
    expect(text("a<br>b")).toBe("a\nb");
    expect(text("a<br/>b<br />c")).toBe("a\nb\nc");
    expect(text("a<br><br>b")).toBe("a\n\nb");
    expect(text("<div>a</div><div>b</div>")).toBe("a\nb");
    expect(text("a<div>b</div>c")).toBe("a\nb\nc");
    expect(text("a<div><br></div>b")).toBe("a\n\nb");
    expect(text("a<br><div>b</div>")).toBe("a\nb");
    expect(text("<p>one</p><p>two</p>")).toBe("one\ntwo");
  });

  it("makes lists of bullets and tables of rows", () => {
    expect(text("<ul><li>one</li><li>two</li></ul>")).toBe("• one\n• two");
    expect(text("before<ol><li>x</li></ol>after")).toBe("before\n• x\nafter");
    expect(text("<table><tr><td>a</td><td>b</td></tr><tr><td>c</td><td>d</td></tr></table>")).toBe("a | b\nc | d");
  });

  it("drops formatting and keeps the words", () => {
    expect(text('<b>x</b> <i>y</i> <span style="color:red">z</span> <font color=red>w</font> <a href="https://example.com/?a=1&b=2">link</a>')).toBe("x y z w link");
    expect(text('<span title="a>b">x</span>')).toBe("x");
  });

  it("decodes entities, once", () => {
    expect(text("&amp; &lt; &gt; &quot; &#39; &#x41; &#65; x&nbsp;y &copy; &alpha;&beta; &hellip;")).toBe("& < > \" ' A A x y © αβ …");
    expect(text("&amp;lt;")).toBe("&lt;");
    expect(text("&foo; &#0; &#xD800; &#99999999999; & alone")).toBe("&foo; &#0; &#xD800; &#99999999999; & alone");
    expect(decodeEntities("&lt;b&gt;")).toBe("<b>");
  });

  it("leaves a lone < alone", () => {
    expect(text("a < b and c > d")).toBe("a < b and c > d");
    expect(text("1<2")).toBe("1<2");
  });

  it("counts pictures and sounds, which are not carried over", () => {
    const result = htmlToText('<img src="a.jpg"> word [sound:a.mp3]<img src=b.png alt="x"><audio controls><source src="a.mp3">no audio</audio>');
    expect(result).toEqual({ text: "word", images: 2, sounds: 2 });
    expect(htmlToText("<video src=x.mp4></video>after").sounds).toBe(1);
    expect(htmlToText("<video src=x.mp4></video>after").text).toBe("after");
  });

  it("drops scripts, styles and comments with what is inside them", () => {
    expect(text("a<script>alert('x<b>')</script>b<style>p{color:red}</style>c<!-- hidden <b> -->d")).toBe("abcd");
    expect(text("a<!-- never closed")).toBe("a");
    expect(text("a<script>never closed")).toBe("a");
  });

  it("writes chemical and mathematical sub- and superscripts as the characters they are", () => {
    expect(text("H<sub>2</sub>O")).toBe("H₂O");
    expect(text("Ca<sup>2+</sup> and SO<sub>4</sub><sup>2−</sup>")).toBe("Ca²⁺ and SO₄²⁻");
    expect(text("x<sup>n</sup> mm<sup>3</sup>")).toBe("xⁿ mm³");
    // A word has no such form: it stays as it was.
    expect(text("a<sup>text</sup>")).toBe("atext");
  });

  it("collapses white space and drops invisible characters", () => {
    expect(text("  a \n\t b\u200b  c  ")).toBe("a b c");
    expect(text("a&nbsp;&nbsp;&nbsp;b")).toBe("a b");
    expect(text("<div> </div><div>a</div><div> </div>")).toBe("a");
  });

  it("does not touch text that has no HTML, nor math and Tajik, Russian, Uzbek letters", () => {
    expect(text("Salom, dunyo!")).toBe("Salom, dunyo!");
    expect(text("Ғ ғ Ӣ ӣ Қ қ Ӯ ӯ Ҳ ҳ Ҷ ҷ — привет, oʻzbek tili")).toBe("Ғ ғ Ӣ ӣ Қ қ Ӯ ӯ Ҳ ҳ Ҷ ҷ — привет, oʻzbek tili");
    expect(text("\\(x^2 + y^2 = z^2\\) and [latex]\\alpha[/latex]")).toBe("\\(x^2 + y^2 = z^2\\) and [latex]\\alpha[/latex]");
  });

  it("is quick on text made to be slow", () => {
    const started = Date.now();
    const n = 150_000;
    for (const evil of ["<a ".repeat(n), "<!--".repeat(n), "<script>".repeat(n), "[sound:".repeat(n), "&a".repeat(n), " ".repeat(n) + "x", "<b>".repeat(n), `<a "`.repeat(n), "\n ".repeat(n), "<img ".repeat(n)]) {
      htmlToText(evil);
    }
    expect(Date.now() - started).toBeLessThan(3000);
  });
});

describe("escapeHtml", () => {
  it("makes text safe to hand back to a template", () => {
    expect(escapeHtml("a < b & c\nd")).toBe("a &lt; b &amp; c<br>d");
    expect(text(escapeHtml("a < b & c\nd"))).toBe("a < b & c\nd");
  });
});
