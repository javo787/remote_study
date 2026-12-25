import { describe, expect, it } from "vitest";
import { lookOf, parseStyles, type Element } from "./css";

const el = (name: string, classes = "", id = ""): Element => ({ name, id, classes: classes ? classes.split(" ") : [] });
/** Anki's page: `<html><body class="card card1">…`. */
const page = [el("html"), el("body", "card card1")];
const look = (css: string, ...path: Element[]) => lookOf(parseStyles(css), [...page, ...path]);

describe("parseStyles", () => {
  it("keeps what changes the words and nothing else", () => {
    expect(parseStyles(".a{color:red;font-size:2em} .b{margin:0}").rules).toHaveLength(0);
    expect(parseStyles(".a{display:none}").rules).toHaveLength(1);
    expect(parseStyles(".a{display:inline-block;border-bottom:2px dashed #999}").rules).toHaveLength(1);
  });

  it("reads a list of selectors as one rule for each", () => {
    expect(look("span, .b, #c {display:none}", el("div", "b")).display).toBe("none");
    expect(look("span, .b, #c {display:none}", el("p", "", "c")).display).toBe("none");
    expect(look("span, .b, #c {display:none}", el("p")).display).toBeNull();
  });

  it("leaves out a rule it cannot judge, so that a card shows more rather than less", () => {
    for (const selector of ["a:hover", "[hidden]", "a + b", "a ~ b", "p::after", ".x:not(.y)", "li:nth-child(2)", "a[href]", "p:first-child", "a >", "> a", "a > > b"]) {
      expect(look(`${selector}{display:none}`, el("a"), el("b"), el("p", "x"), el("li"), el("a")).display, selector).toBeNull();
    }
    // One selector it does not understand does not take the others of the list with it.
    expect(look("a:hover, .x {display:none}", el("p", "x")).display).toBe("none");
  });

  it("skips at-rules with everything inside them, and what comes before a rule", () => {
    expect(look("@media (max-width: 600px) { .x { display:none } } .y { display:none }", el("p", "x")).display).toBeNull();
    expect(look("@media (max-width: 600px) { .x { display:none } } .y { display:none }", el("p", "y")).display).toBe("none");
    expect(look('@import url("a.css"); @charset "utf-8"; .y { display:none }', el("p", "y")).display).toBe("none");
    expect(look('@font-face { font-family: f; src: url("data:font/woff2;base64,AAAA}BBBB") } .y { display:none }', el("p", "y")).display).toBe("none");
    // What stands before the brace of an at-rule is not a list of selectors, even when it has commas in it.
    expect(look("@media screen, p { color: red; display: none }", el("p")).display).toBeNull();
    expect(look("@page :first, .x { display: none }", el("p", "x")).display).toBeNull();
  });

  it("ignores comments, and braces in strings", () => {
    expect(look("/* .x { display: none } */ .y { display:none }", el("p", "x")).display).toBeNull();
    expect(look('.x::after{content:"}"} .y { display:none }', el("p", "y")).display).toBe("none");
    expect(look(".y { display:none /* really */ }", el("p", "y")).display).toBe("none");
  });

  it("does not choke on css that is broken", () => {
    for (const css of ["", "{", "}", "{}{", ".a{", ".a{display:none", ".a{display:none;;;}", "a{{{{display:none}", '.a{content:"', ".a{display}", ":{display:none}", "{display:none}", ".a b c d e f g h i{display:none}"]) {
      expect(() => parseStyles(css), css).not.toThrow();
    }
    expect(look(".a{display:none", el("p", "a")).display).toBe("none");
  });
});

describe("lookOf", () => {
  it("finds an element by tag, class and id, and by where it sits", () => {
    const css = "summary.badge .gr{display:none} .ruletext .gl{display:none}";
    const badge = [el("details", "rule"), el("summary", "badge")];
    const rule = [el("details", "rule"), el("div", "ruletext")];
    expect(look(css, ...badge, el("span", "gr")).display).toBe("none");
    expect(look(css, ...badge, el("span", "gl")).display).toBeNull();
    expect(look(css, ...rule, el("span", "gl")).display).toBe("none");
    expect(look(css, ...rule, el("span", "gr")).display).toBeNull();
    // Further down counts too, for a space; for `>` it has to be the parent.
    expect(look(css, ...badge, el("b"), el("span", "gr")).display).toBe("none");
    expect(look(".a > .b{display:none}", el("div", "a"), el("span", "b")).display).toBe("none");
    expect(look(".a > .b{display:none}", el("div", "a"), el("i"), el("span", "b")).display).toBeNull();
    expect(look(".a>.b{display:none}", el("div", "a"), el("span", "b")).display).toBe("none");
    expect(look("span.b#c.d{display:none}", el("span", "d b", "c")).display).toBe("none");
    expect(look("span.b#c.d{display:none}", el("span", "b", "c")).display).toBeNull();
    expect(look("DIV{display:none}", el("div")).display).toBe("none");
    expect(look("*{display:none}", el("div")).display).toBe("none");
  });

  it("knows the page: the body has the class `card`, and `card1` for the first template", () => {
    expect(look(".card .x{display:none}", el("div", "x")).display).toBe("none");
    expect(look(".card1 .x{display:none}", el("div", "x")).display).toBe("none");
    expect(look(".card2 .x{display:none}", el("div", "x")).display).toBeNull();
    expect(look("body .x{display:none}", el("div", "x")).display).toBe("none");
    // The night-mode half of a stylesheet is not the day.
    expect(look(".nightMode .x{display:none}", el("div", "x")).display).toBeNull();
    expect(look(".card.nightMode .x{display:none}", el("div", "x")).display).toBeNull();
  });

  it("lets the stronger rule win, and the later of two equals", () => {
    const x = el("span", "x");
    expect(look(".x{display:none} .x{display:block}", x).display).toBe("block");
    expect(look(".x{display:block} .x{display:none}", x).display).toBe("none");
    expect(look(".y .x{display:block} .x{display:none}", el("div", "y"), x).display).toBe("block");
    expect(look("#i{display:block} .x{display:none}", el("span", "x", "i")).display).toBe("block");
    expect(look(".x{display:none !important} #i{display:block}", el("span", "x", "i")).display).toBe("none");
    expect(look(".x{display:none} span{display:block}", x).display).toBe("none");
  });

  it("lets a style attribute win over the rules, but not over `!important`", () => {
    const x = el("span", "x");
    expect(lookOf(parseStyles(".x{display:none}"), [...page, x], "display:block").display).toBe("block");
    expect(lookOf(parseStyles(".x{display:none !important}"), [...page, x], "display:block").display).toBe("none");
    expect(lookOf(parseStyles(""), [...page, x], "color:red; DISPLAY : None").display).toBe("none");
  });

  it("says whether a box has a line under it", () => {
    const x = el("span", "x");
    expect(look(".x{display:inline-block;border-bottom:2px dashed #94a3b8}", x)).toEqual({ display: "inline-block", line: true });
    expect(look(".x{border:1px solid}", x).line).toBe(true);
    expect(look(".x{border-bottom-style:dotted}", x).line).toBe(true);
    for (const none of ["border-bottom:none", "border-bottom:0", "border-bottom:0px solid red", "border:none", "border-bottom-style:hidden"]) {
      expect(look(`.x{${none}}`, x).line, none).toBe(false);
    }
    expect(look(".x{border-bottom:2px solid} .x{border-bottom:none}", x).line).toBe(false);
    expect(look(".y{color:red}", x).line).toBe(false);
  });

  it("takes the first word of display", () => {
    expect(look(".x{display:  FLEX  }", el("div", "x")).display).toBe("flex");
    expect(look(".x{display:inline flow-root}", el("div", "x")).display).toBe("inline");
  });
});

describe("styles made to be slow", () => {
  it("are read and used quickly, and in the amounts that are allowed", () => {
    const started = Date.now();
    const n = 100_000;
    const evil = [
      ".a ".repeat(n) + "{display:none}",
      ".a{display:none}".repeat(n),
      "{".repeat(n),
      "}".repeat(n),
      '"'.repeat(n),
      "/*".repeat(n),
      "@media{".repeat(n),
      `.a{${"display:none;".repeat(n)}}`,
      `.x{display:none}${" ".repeat(n)}.y>`,
      "a,".repeat(n) + "{display:none}",
      "a > ".repeat(n) + "b{display:none}",
      "x".repeat(n),
    ];
    for (const css of evil) {
      const styles = parseStyles(css);
      expect(styles.rules.length).toBeLessThanOrEqual(400);
      lookOf(styles, [...page, el("a", "a"), el("b")]);
    }
    expect(Date.now() - started).toBeLessThan(3000);
  });

  it("do not make a long chain of descendants cost more than a bounded amount of work", () => {
    const started = Date.now();
    const deep = Array.from({ length: 60 }, () => el("div", "a"));
    // Eight levels that can all be matched in very many ways, and then one that never can.
    const css = ".a .a .a .a .a .a .a .a .never{display:none}".repeat(300);
    for (let i = 0; i < 200; i++) lookOf(parseStyles(css), [...page, ...deep, el("span", "never")]);
    expect(Date.now() - started).toBeLessThan(3000);
  });
});
