/**
 * Anki keeps card text as HTML; the cards here are plain text. This turns one into the other the way a reader would see
 * it: line breaks stay, lists become bullets, formatting disappears, entities are decoded, and pictures and sounds are
 * counted (they are not carried over) so the teacher can be told what was left out.
 *
 * No Node imports: the browser reads Anki's text exports with this too.
 */
import { lookOf, type Element, type Styles } from "./css";

export interface PlainText {
  text: string;
  images: number;
  sounds: number;
  /**
   * Only when read with styles: what the card keeps behind a tap, a `<details>` (its title first, then its text).
   * It is not in `text`; it is a clue, like Anki's `{{hint:…}}`.
   */
  details?: string[];
}

/**
 * What a card looks like once the CSS of its note type is applied (see `css.ts`): hidden things are left out, the
 * pieces of a row are kept apart, an empty box with a line under it is a gap (`____`), and a closed `<details>` is not
 * part of the text but a clue (`details`). Without it the text is the HTML as it stands, which is what a text export
 * from Anki needs.
 */
export interface Reading {
  styles: Styles;
  /** The classes of the page's `<body>`: Anki gives it `card`, and `card1` for the first template. */
  body?: readonly string[];
  /** Shared by the calls of one import: how many more elements may be looked at in all; past it the CSS is not read. */
  budget?: { left: number };
}

const NAMED: Record<string, string> = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", ensp: " ", emsp: " ", thinsp: " ",
  ndash: "–", mdash: "—", hellip: "…", laquo: "«", raquo: "»", lsquo: "‘", rsquo: "’", ldquo: "“", rdquo: "”", bull: "•", middot: "·",
  deg: "°", plusmn: "±", times: "×", divide: "÷", micro: "µ", copy: "©", reg: "®", trade: "™", euro: "€", pound: "£", cent: "¢", sect: "§", para: "¶",
  larr: "←", rarr: "→", uarr: "↑", darr: "↓", harr: "↔", lArr: "⇐", rArr: "⇒", hArr: "⇔",
  le: "≤", ge: "≥", ne: "≠", asymp: "≈", equiv: "≡", infin: "∞", minus: "−", radic: "√", sum: "∑", prod: "∏", part: "∂", nabla: "∇", int: "∫", prop: "∝",
  sup1: "¹", sup2: "²", sup3: "³", frac12: "½", frac14: "¼", frac34: "¾",
  alpha: "α", beta: "β", gamma: "γ", delta: "δ", epsilon: "ε", zeta: "ζ", eta: "η", theta: "θ", iota: "ι", kappa: "κ", lambda: "λ", mu: "μ", nu: "ν", xi: "ξ",
  pi: "π", rho: "ρ", sigma: "σ", tau: "τ", upsilon: "υ", phi: "φ", chi: "χ", psi: "ψ", omega: "ω",
  Alpha: "Α", Beta: "Β", Gamma: "Γ", Delta: "Δ", Theta: "Θ", Lambda: "Λ", Pi: "Π", Sigma: "Σ", Phi: "Φ", Psi: "Ψ", Omega: "Ω",
};

export function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]{1,8}|#\d{1,8}|[a-z][a-z0-9]{1,31});/gi, (whole, body: string) => {
    if (body[0] === "#") {
      const code = body[1] === "x" || body[1] === "X" ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10);
      return code > 0 && code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff) ? String.fromCodePoint(code) : whole;
    }
    return NAMED[body] ?? NAMED[body.toLowerCase()] ?? whole;
  });
}

/** Text that is to be shown as HTML again (what a card filter hands back to the template it sits in). */
export const escapeHtml = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/\r?\n/g, "<br>");

const SUPERSCRIPT: Record<string, string> = { "0": "⁰", "1": "¹", "2": "²", "3": "³", "4": "⁴", "5": "⁵", "6": "⁶", "7": "⁷", "8": "⁸", "9": "⁹", "+": "⁺", "-": "⁻", "−": "⁻", "=": "⁼", "(": "⁽", ")": "⁾", n: "ⁿ", i: "ⁱ" };
const SUBSCRIPT: Record<string, string> = { "0": "₀", "1": "₁", "2": "₂", "3": "₃", "4": "₄", "5": "₅", "6": "₆", "7": "₇", "8": "₈", "9": "₉", "+": "₊", "-": "₋", "−": "₋", "=": "₌", "(": "₍", ")": "₎", a: "ₐ", e: "ₑ", o: "ₒ", x: "ₓ" };

/** `H<sub>2</sub>O` -> `H₂O`, `Ca<sup>2+</sup>` -> `Ca²⁺`, when every character has such a form; otherwise as it was. */
function script(text: string, map: Record<string, string>): string {
  const chars = [...text.trim()];
  return chars.length && chars.every((c) => map[c]) ? chars.map((c) => map[c]).join("") : text;
}

/**
 * A tag: `<name ...>` or `</name>`; quoted attribute values may hold anything, and a `<` can only start the next tag.
 * That last rule keeps the search linear on text like "<a <a <a <a": nothing here may take quadratic time, because
 * the text is whatever a stranger put in a file.
 */
const TAG = /<\/?[a-zA-Z](?:"[^"]*"|'[^']*'|[^'"<>])*>/g;
const BLOCK = new Set(["div", "p", "ul", "ol", "table", "tr", "blockquote", "pre", "h1", "h2", "h3", "h4", "h5", "h6", "section", "article", "header", "footer", "dl", "dt", "dd", "center", "hr", "li", "details", "summary"]);

function withoutComments(html: string): string {
  let out = "";
  let at = 0;
  for (;;) {
    const open = html.indexOf("<!--", at);
    if (open < 0) return out + html.slice(at);
    out += html.slice(at, open);
    const close = html.indexOf("-->", open + 4);
    if (close < 0) return out;
    at = close + 3;
  }
}

const VOID = new Set(["br", "hr", "img", "input", "wbr", "meta", "link", "source", "track", "area", "base", "col", "embed", "param"]);
const RAW = new Set(["script", "style", "audio", "video"]);
/** `display` values that make an element a block of its own, and those that put its children side by side. */
const BOXES = new Set(["block", "flex", "grid", "list-item", "table", "flow-root"]);
const ROWS = new Set(["flex", "inline-flex", "grid", "inline-grid"]);
/** The deepest nesting and the most elements one text is looked through for CSS; what goes past is read as it stands. */
const MAX_DEPTH = 48;
const MAX_ELEMENTS = 1_000;
const GAP = "____";

const attribute = (name: string) => new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s"'>]+))`, "i");
const CLASS = attribute("class");
const ID = attribute("id");
const STYLE = attribute("style");
const HIDDEN = /\shidden(?=[\s=>/])/i;
const OPEN = /\sopen(?=[\s=>/])/i;
const valueOf = (found: RegExpExecArray | null) => (found ? (found[1] ?? found[2] ?? found[3] ?? "") : "");

interface Sink {
  out: string;
  lineStart: boolean;
}

interface Open extends Element {
  /** It began a stretch that is not shown. */
  hides: boolean;
  /** Its children sit side by side. */
  row: boolean;
  /** If nothing comes of it, it is a gap to fill in. */
  gap: boolean;
  /** It stands on lines of its own although its tag is not a block. */
  box: boolean;
  /** Where it began, for a gap: the text it came to after that is what the box holds. */
  at: Sink;
  mark: number;
  start: boolean;
}

/** `<html>` and `<body>` are always there, so that a selector like `.card .x` finds its `.card`. */
const FLOOR = 2;

/** Runs of space, odd characters and blank lines made tidy. */
const finish = (out: string) =>
  out
    .replace(/[\u200b\ufeff]/g, "")
    .replace(/\u00a0/g, " ")
    // Runs of spaces first: the patterns below would be slow on a very long run.
    .replace(/ {2,}/g, " ")
    .replace(/ \| ?(?=\n|$)/g, "")
    .replace(/ \n/g, "\n")
    .replace(/\n /g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

export function htmlToText(html: string, reading?: Reading): PlainText {
  let images = 0;
  let sounds = 0;
  // A file name is not long; the limit keeps a stray "[sound:" from searching to the end of the text each time.
  const source = withoutComments(html).replace(/\[sound:[^\]\n]{0,300}\]/gi, () => {
    sounds++;
    return "";
  });

  const root: Sink = { out: "", lineStart: true };
  let sink = root;
  let mode: "sup" | "sub" | null = null;
  const lineBreak = () => {
    sink.out += "\n";
    sink.lineStart = true;
  };
  const text = (raw: string) => {
    let s = decodeEntities(raw.replace(/\s+/g, " "));
    if (sink.lineStart) s = s.replace(/^ +/, "");
    if (!s) return;
    if (mode) s = script(s, mode === "sup" ? SUPERSCRIPT : SUBSCRIPT);
    sink.out += s;
    sink.lineStart = false;
  };

  // With styles the open elements are followed, so that a selector can be tried on each one as it opens.
  const styles = reading?.styles ?? null;
  const budget = reading?.budget;
  const details: string[] = [];
  const stack: Open[] = [];
  const floor = (name: string, classes: readonly string[]): Open => ({ name, id: "", classes, hides: false, row: false, gap: false, box: false, at: root, mark: 0, start: true });
  if (styles) stack.push(floor("html", []), floor("body", reading?.body ?? ["card"]));
  let styled = styles !== null;
  let looked = 0;
  // Indexes in `stack`: the element that began a hidden stretch, the <details> that is open, and its <summary>.
  let hiddenAt = -1;
  let detailsAt = -1;
  let summaryAt = -1;
  let detailsHome: Sink = root;
  let summaryHome: Sink = root;
  let label = "";

  /** Closes elements down to `length` open ones, wherever they end: text that goes elsewhere is brought back. */
  const closeTo = (length: number) => {
    while (stack.length > length) {
      const el = stack.pop()!;
      const index = stack.length;
      if (index === summaryAt) {
        label = finish(sink.out);
        sink = summaryHome;
        summaryAt = -1;
      }
      if (index === detailsAt) {
        const body = finish(sink.out);
        sink = detailsHome;
        detailsAt = -1;
        for (const piece of [label, body]) if (piece) details.push(piece);
        label = "";
        if (!sink.lineStart) lineBreak();
      }
      if (index === hiddenAt) {
        hiddenAt = -1;
        continue;
      }
      if (hiddenAt >= 0) continue;
      if (el.gap && sink === el.at && !sink.out.slice(el.mark).trim()) {
        // Nothing in it but space (`&nbsp;` is how some decks keep an empty box open): a gap to fill in.
        sink.out = sink.out.slice(0, el.mark);
        sink.lineStart = el.start;
        text(GAP);
      }
      if (el.box && !sink.lineStart) lineBreak();
      if (stack[stack.length - 1]!.row && !sink.lineStart) sink.out += " ";
    }
  };

  const openElement = (name: string, tag: string) => {
    if (stack.length - FLOOR >= MAX_DEPTH || ++looked > MAX_ELEMENTS || (budget && --budget.left < 0)) {
      // Too much to look through: the rest is read as it stands.
      closeTo(FLOOR);
      styled = false;
      hiddenAt = -1;
      return;
    }
    const classes = valueOf(CLASS.exec(tag)).trim();
    const el: Open = { name, id: valueOf(ID.exec(tag)), classes: classes ? classes.split(/\s+/) : [], hides: false, row: false, gap: false, box: false, at: sink, mark: 0, start: true };
    const parent = stack[stack.length - 1]!;
    stack.push(el);
    if (hiddenAt >= 0) return;
    const bare = tag.replace(/"[^"]*"|'[^']*'/g, '""');
    const look = lookOf(styles!, stack, valueOf(STYLE.exec(tag)));
    if (look.display === "none" || HIDDEN.test(bare)) {
      el.hides = true;
      hiddenAt = stack.length - 1;
      return;
    }
    if (parent.row && !sink.lineStart) sink.out += " ";
    el.row = look.display !== null && ROWS.has(look.display);
    el.box = look.display !== null && BOXES.has(look.display) && !BLOCK.has(name);
    if (el.box && !sink.lineStart) lineBreak();
    if (look.display === "inline-block" && look.line) {
      el.gap = true;
      el.at = sink;
      el.mark = sink.out.length;
      el.start = sink.lineStart;
    }
    if (name === "details" && detailsAt < 0 && !OPEN.test(bare)) {
      // Closed, it is a clue behind a tap, not part of what the card says.
      if (!sink.lineStart) lineBreak();
      detailsAt = stack.length - 1;
      detailsHome = sink;
      sink = { out: "", lineStart: true };
    } else if (name === "summary" && detailsAt >= 0 && stack.length - 1 === detailsAt + 1) {
      summaryAt = stack.length - 1;
      summaryHome = sink;
      sink = { out: "", lineStart: true };
    }
  };

  const closeElement = (name: string) => {
    for (let i = stack.length - 1; i >= FLOOR; i--) {
      if (stack[i]!.name === name) {
        closeTo(i);
        return;
      }
    }
  };

  let last = 0;
  // Inside <script>, <style>, <audio> and <video> nothing is text.
  let skipping: string | null = null;
  for (const match of source.matchAll(TAG)) {
    const closing = match[0][1] === "/";
    const name = /^<\/?([a-zA-Z][a-zA-Z0-9-]*)/.exec(match[0])![1]!.toLowerCase();
    if (skipping) {
      if (closing && name === skipping) {
        skipping = null;
        last = match.index + match[0].length;
      }
      continue;
    }
    if (hiddenAt < 0) text(source.slice(last, match.index));
    last = match.index + match[0].length;
    const track = styled && !VOID.has(name) && !RAW.has(name);
    if (track && !closing) openElement(name, match[0]);
    const shown = hiddenAt < 0;
    if (!closing && RAW.has(name)) {
      if (shown && (name === "audio" || name === "video")) sounds++;
      if (!match[0].endsWith("/>")) skipping = name;
    } else if (name === "br") {
      if (shown) lineBreak();
    } else if (name === "img") {
      if (shown) images++;
    } else if (name === "sup" || name === "sub") {
      if (shown) mode = closing ? null : name;
    } else if (name === "td" || name === "th") {
      if (closing && shown) text(" | ");
    } else if (BLOCK.has(name) && shown) {
      if (!sink.lineStart) lineBreak();
      if (name === "li" && !closing) {
        sink.out += "• ";
        sink.lineStart = false;
      }
    }
    if (track && (closing || match[0].endsWith("/>"))) {
      // A closing tag ends the nearest open element of its name; `<span/>` is an element with nothing in it.
      if (closing) closeElement(name);
      else closeTo(stack.length - 1);
    }
  }
  if (!skipping && hiddenAt < 0) text(source.slice(last));
  closeTo(FLOOR);

  const result: PlainText = { text: finish(root.out), images, sounds };
  if (styles) result.details = details;
  return result;
}
