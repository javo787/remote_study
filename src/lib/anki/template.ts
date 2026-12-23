import { clozeAnswers, clozeQuestion, clozeRevealed } from "./cloze";
import { escapeHtml, htmlToText } from "./text";

/**
 * Anki card templates: `{{Field}}`, `{{#Field}}shown if it has text{{/Field}}`, `{{^Field}}shown if it has none{{/Field}}`,
 * and filters like `{{cloze:Text}}` or `{{type:Back}}`. A card is one template filled in with one note's fields; the
 * front is the question, the back is what follows `<hr id=answer>`. Rendering gives HTML, which `htmlToText` then flattens.
 */
export interface RenderContext {
  side: "front" | "back";
  /** A field of the note as stored (HTML); `undefined` if the note type has no such field. */
  field(name: string): string | undefined;
  /** Names Anki fills in itself: FrontSide, Tags, Type, Deck, Subdeck, Card. */
  special: Readonly<Record<string, string>>;
  /** For a cloze note type: the number of the cloze this card is about. */
  cloze?: number;
  /** What the rendering came across: texts of `{{hint:…}}` fields, and the fields run through `{{cloze:…}}`. */
  found: { hints: string[]; cloze: string[] };
}

type Node =
  | { type: "text"; text: string }
  | { type: "field"; filters: string[]; name: string }
  | { type: "section"; name: string; inverted: boolean; children: Node[] };

const TAG = /\{\{([^{}]*)\}\}/g;
const MAX_NESTING = 32;

export function parseTemplate(template: string): Node[] {
  const root: Node[] = [];
  const open: Array<{ children: Node[] }> = [{ children: root }];
  const here = () => open[open.length - 1]!.children;
  let last = 0;
  for (const match of template.matchAll(TAG)) {
    if (match.index > last) here().push({ type: "text", text: template.slice(last, match.index) });
    last = match.index + match[0].length;
    const inner = match[1]!.trim();
    if (inner.startsWith("!")) continue;
    if (inner.startsWith("#") || inner.startsWith("^")) {
      const section: Node = { type: "section", name: inner.slice(1).trim(), inverted: inner[0] === "^", children: [] };
      here().push(section);
      if (open.length < MAX_NESTING) open.push(section);
      continue;
    }
    if (inner.startsWith("/")) {
      if (open.length > 1) open.pop();
      continue;
    }
    const parts = inner.split(":").map((p) => p.trim());
    const name = parts.pop() ?? "";
    here().push({ type: "field", filters: parts, name });
  }
  if (last < template.length) here().push({ type: "text", text: template.slice(last) });
  return root;
}

/** Anki counts a field as empty when it holds nothing but space and line breaks. */
const EMPTY = /^(?:\s|\u200b|<\/?(?:br|div)\s?\/?>)*$/i;
export const isEmpty = (html: string) => EMPTY.test(html);

function filtered(filter: string, text: string, ctx: RenderContext): string {
  const name = filter.split(/\s/)[0]!;
  switch (name) {
    case "text":
      return escapeHtml(htmlToText(text).text);
    case "hint":
      if (!isEmpty(text)) ctx.found.hints.push(text);
      return "";
    case "type":
      // The box to type the answer in is not here; on the back the right answer is shown.
      return ctx.side === "back" ? text : "";
    case "cloze":
      if (ctx.cloze === undefined) return text;
      ctx.found.cloze.push(text);
      return ctx.side === "front" ? clozeQuestion(text, ctx.cloze) : clozeRevealed(text);
    case "tts":
      return "";
    default:
      return text;
  }
}

function render(nodes: Node[], ctx: RenderContext): string {
  let out = "";
  for (const node of nodes) {
    if (node.type === "text") {
      out += node.text;
      continue;
    }
    const value = ctx.field(node.name) ?? ctx.special[node.name] ?? "";
    if (node.type === "section") {
      if (isEmpty(value) === node.inverted) out += render(node.children, ctx);
      continue;
    }
    // `{{a:b:Field}}`: the filter next to the field runs first.
    out += [...node.filters].reverse().reduce((text, filter) => filtered(filter, text, ctx), value);
  }
  return out;
}

export const renderTemplate = (template: string, ctx: RenderContext): string => render(parseTemplate(template), ctx);

/** The cloze answers of every field that went through `{{cloze:…}}`, which is what the card asks for. */
export const hiddenByCloze = (sources: string[], n: number): string[] => sources.flatMap((source) => clozeAnswers(source, n));
