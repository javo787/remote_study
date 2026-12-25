/**
 * Anki shows a card as a web page, and the CSS of its note type decides what is on that page. Plain text has no
 * colours, fonts or sizes, but three things in that CSS change the words themselves, and only these are read:
 *
 *   - `display: none` hides a piece of the card. A template that prints one field twice and hides a different half
 *     of it each time (the title in a badge, the rule under it) would otherwise show both halves twice.
 *   - `display: flex` or `grid` puts the pieces of a box side by side, so `<span>ich</span><span>mache</span>` reads
 *     "ich mache" and not "ichmache".
 *   - An empty box with a line under it (`display: inline-block` and a bottom border) is a gap to fill in.
 *
 * A selector is understood when it is made of tags, classes and ids joined by spaces and `>`. A rule with anything
 * else in its selector (`:nth-child`, `[attr]`, `+`, `~`, `::after`) is skipped, so when in doubt a card shows more,
 * never less. At-rules (`@media`, `@font-face`) are skipped with everything inside them.
 *
 * The CSS comes out of a file a stranger made, so nothing here may take more than linear time on it, and every
 * amount is capped.
 *
 * No Node imports: this runs wherever `text.ts` does.
 */
export interface Compound {
  /** Lower case; `null` or `*` for any. */
  tag: string | null;
  id: string | null;
  classes: string[];
}

interface Selector {
  parts: Compound[];
  /** `joins[i]` sits between `parts[i]` and `parts[i + 1]`: a space (anywhere inside) or `>` (directly inside). */
  joins: Array<" " | ">">;
  /** How specific it is, for the rule that wins when several apply: ids, then classes, then tags. */
  weight: number;
}

interface Rule {
  selector: Selector;
  display: string | null;
  /** Whether a line is drawn under the box; `null` if the rule says nothing about it. */
  line: boolean | null;
  importantDisplay: boolean;
  importantLine: boolean;
}

export interface Styles {
  readonly rules: readonly Rule[];
}

export const NO_STYLES: Styles = { rules: [] };

/** An element as far as a selector can tell. */
export interface Element {
  name: string;
  id: string;
  classes: readonly string[];
}

export interface Look {
  /** The value of `display` that applies (lower case, its first word), if any rule or `style` says one. */
  display: string | null;
  /** An empty box that is a gap to fill in has this: a line under it. */
  line: boolean;
}

const MAX_CSS = 200_000;
const MAX_RULES = 400;
const MAX_BLOCK = 4_000;
const MAX_SELECTOR = 200;
const MAX_PARTS = 8;
/** How many comparisons one element may cost, in all rules together. */
const MATCH_STEPS = 4_000;
const IMPORTANT = 10_000_000_000;
/** A `style="…"` attribute beats every selector. */
const INLINE = 2_000_000_000;

function withoutComments(css: string): string {
  let out = "";
  let at = 0;
  for (;;) {
    const open = css.indexOf("/*", at);
    if (open < 0) return out + css.slice(at);
    out += css.slice(at, open);
    const close = css.indexOf("*/", open + 2);
    if (close < 0) return out;
    at = close + 2;
  }
}

/** The `}` that closes the block whose `{` comes just before `from`; strings may hold braces. */
function blockEnd(source: string, from: number): number {
  let depth = 1;
  let quote = 0;
  for (let p = from; p < source.length; p++) {
    const c = source.charCodeAt(p);
    if (quote) {
      if (c === 92) p++;
      else if (c === quote || c === 10) quote = 0;
    } else if (c === 34 || c === 39) quote = c;
    else if (c === 123) depth++;
    else if (c === 125 && --depth === 0) return p;
  }
  return source.length;
}

interface Declared {
  display: string | null;
  line: boolean | null;
  importantDisplay: boolean;
  importantLine: boolean;
}

/** A border counts as a line when it is not `none`, `hidden` or zero wide. */
function drawsLine(value: string): boolean {
  const words = value.split(/\s+/).filter(Boolean);
  if (!words.length || words.some((w) => w === "none" || w === "hidden")) return false;
  return !/^0(?:px|em|rem|pt)?$/.test(words[0]!);
}

function declarations(block: string): Declared {
  const out: Declared = { display: null, line: null, importantDisplay: false, importantLine: false };
  for (const declaration of block.split(";")) {
    if (declaration.length > 300) continue;
    const colon = declaration.indexOf(":");
    if (colon < 0) continue;
    const property = declaration.slice(0, colon).trim().toLowerCase();
    if (property !== "display" && property !== "border" && property !== "border-bottom" && property !== "border-bottom-style") continue;
    let value = declaration.slice(colon + 1).trim().toLowerCase();
    const important = /!\s*important$/.test(value);
    if (important) value = value.replace(/!\s*important$/, "").trim();
    if (property === "display") {
      out.display = value.split(/\s+/)[0] ?? "";
      out.importantDisplay = important;
    } else {
      out.line = drawsLine(value);
      out.importantLine = important;
    }
  }
  return out;
}

const NAME = "[\\p{L}_][\\p{L}\\p{N}_-]*";
const COMPOUND = new RegExp(`^(\\*|${NAME})?((?:[.#]${NAME})*)$`, "u");
const PIECE = new RegExp(`([.#])(${NAME})`, "gu");

function parseSelector(text: string): Selector | null {
  if (!text || text.length > MAX_SELECTOR) return null;
  const parts: Compound[] = [];
  const joins: Array<" " | ">"> = [];
  let join: " " | ">" | null = null;
  let weight = 0;
  for (const token of text.replace(/>/g, " > ").trim().split(/\s+/)) {
    if (token === ">") {
      if (join !== null || parts.length === 0) return null;
      join = ">";
      continue;
    }
    const found = COMPOUND.exec(token);
    if (!found) return null;
    const compound: Compound = { tag: found[1] ? found[1].toLowerCase() : null, id: null, classes: [] };
    for (const piece of found[2]!.matchAll(PIECE)) {
      if (piece[1] === ".") compound.classes.push(piece[2]!);
      else if (compound.id === null) compound.id = piece[2]!;
      else return null;
    }
    if (parts.length) joins.push(join ?? " ");
    join = null;
    parts.push(compound);
    weight += (compound.id ? 1_000_000 : 0) + compound.classes.length * 1_000 + (compound.tag && compound.tag !== "*" ? 1 : 0);
  }
  if (join !== null || !parts.length || parts.length > MAX_PARTS) return null;
  return { parts, joins, weight };
}

/** Reads the rules of a note type's CSS that matter for the text of its cards. */
export function parseStyles(css: string): Styles {
  const source = withoutComments(css.length > MAX_CSS ? css.slice(0, MAX_CSS) : css);
  const rules: Rule[] = [];
  let at = 0;
  while (at < source.length && rules.length < MAX_RULES) {
    const open = source.indexOf("{", at);
    if (open < 0) break;
    const close = blockEnd(source, open + 1);
    const prelude = source.slice(at, open);
    at = close + 1;
    // What comes before the selector can be `@import …;` and the like.
    const head = prelude.slice(prelude.lastIndexOf(";") + 1).trim();
    if (head.startsWith("@") || close - open > MAX_BLOCK) continue;
    const declared = declarations(source.slice(open + 1, close));
    if (declared.display === null && declared.line === null) continue;
    for (const text of head.split(",")) {
      const selector = parseSelector(text.trim());
      if (selector && rules.length < MAX_RULES) rules.push({ selector, ...declared });
    }
  }
  return { rules };
}

function compoundMatches(compound: Compound, element: Element): boolean {
  if (compound.tag !== null && compound.tag !== "*" && compound.tag !== element.name) return false;
  if (compound.id !== null && compound.id !== element.id) return false;
  for (const name of compound.classes) if (!element.classes.includes(name)) return false;
  return true;
}

/** Whether `selector` fits `stack[at]`; the elements before it in `stack` are its ancestors. */
function matches(selector: Selector, stack: readonly Element[], at: number, steps: { left: number }): boolean {
  const from = (part: number, index: number): boolean => {
    if (--steps.left < 0 || !compoundMatches(selector.parts[part]!, stack[index]!)) return false;
    if (part === 0) return true;
    if (selector.joins[part - 1] === ">") return index > 0 && from(part - 1, index - 1);
    for (let up = index - 1; up >= 0; up--) if (from(part - 1, up)) return true;
    return false;
  };
  return from(selector.parts.length - 1, at);
}

/** The styles that apply to `stack[stack.length - 1]`, whose ancestors come before it; `inline` is its `style` attribute. */
export function lookOf(styles: Styles, stack: readonly Element[], inline = ""): Look {
  const at = stack.length - 1;
  const self = stack[at]!;
  const steps = { left: MATCH_STEPS };
  let display: string | null = null;
  let displayRank = -1;
  let line: boolean | null = null;
  let lineRank = -1;
  for (const rule of styles.rules) {
    const last = rule.selector.parts[rule.selector.parts.length - 1]!;
    if (!compoundMatches(last, self) || !matches(rule.selector, stack, at, steps)) continue;
    // The later of two equally strong rules wins.
    if (rule.display !== null) {
      const rank = rule.selector.weight + (rule.importantDisplay ? IMPORTANT : 0);
      if (rank >= displayRank) {
        display = rule.display;
        displayRank = rank;
      }
    }
    if (rule.line !== null) {
      const rank = rule.selector.weight + (rule.importantLine ? IMPORTANT : 0);
      if (rank >= lineRank) {
        line = rule.line;
        lineRank = rank;
      }
    }
  }
  if (inline) {
    const declared = declarations(inline);
    if (declared.display !== null && INLINE + (declared.importantDisplay ? IMPORTANT : 0) >= displayRank) display = declared.display;
    if (declared.line !== null && INLINE + (declared.importantLine ? IMPORTANT : 0) >= lineRank) line = declared.line;
  }
  return { display, line: line === true };
}
