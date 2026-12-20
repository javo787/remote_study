/**
 * Anki's cloze deletions: `{{c1::answer}}` or `{{c1::answer::hint}}` inside a note's text. A note with clozes numbered
 * 1 and 2 makes two cards; card 1 hides the c1 parts and shows the rest. Clozes may be nested and may span lines.
 */
export type ClozeNode = string | { n: number; body: ClozeNode[]; hint: string | null };

const OPEN = /\{\{c(\d+)::/y;
/** Nesting deeper than this is text, not structure; a hostile note must not be able to exhaust the stack. */
const MAX_DEPTH = 24;

export function parseCloze(source: string): ClozeNode[] {
  let i = 0;
  const read = (depth: number): ClozeNode[] => {
    const nodes: ClozeNode[] = [];
    let text = "";
    const flush = () => {
      if (text) nodes.push(text);
      text = "";
    };
    while (i < source.length) {
      if (source.startsWith("{{c", i) && depth < MAX_DEPTH) {
        OPEN.lastIndex = i;
        const open = OPEN.exec(source);
        if (open) {
          flush();
          i += open[0].length;
          const body = read(depth + 1);
          const tail = body[body.length - 1];
          let hint: string | null = null;
          // "answer::hint": the hint is whatever follows the last "::" of the cloze's own text.
          if (typeof tail === "string" && tail.includes("::")) {
            const at = tail.lastIndexOf("::");
            hint = tail.slice(at + 2);
            body[body.length - 1] = tail.slice(0, at);
          }
          nodes.push({ n: Number(open[1]), body, hint });
          continue;
        }
      }
      if (depth > 0 && source.startsWith("}}", i)) {
        i += 2;
        flush();
        return nodes;
      }
      text += source[i++];
    }
    flush();
    return nodes;
  };
  return read(0);
}

const reveal = (nodes: ClozeNode[]): string => nodes.map((node) => (typeof node === "string" ? node : reveal(node.body))).join("");

/** All the text with every cloze shown, which is how the back of a card reads. */
export const clozeRevealed = (source: string) => reveal(parseCloze(source));

/** The front of card `n`: its clozes become `[…]` (or `[hint]`), the others are shown. */
export function clozeQuestion(source: string, n: number): string {
  const hide = (nodes: ClozeNode[]): string =>
    nodes.map((node) => (typeof node === "string" ? node : node.n === n ? `[${node.hint || "…"}]` : hide(node.body))).join("");
  return hide(parseCloze(source));
}

/** What card `n` hides, in the order it appears. */
export function clozeAnswers(source: string, n: number): string[] {
  const out: string[] = [];
  const walk = (nodes: ClozeNode[]) => {
    for (const node of nodes) {
      if (typeof node === "string") continue;
      if (node.n === n) out.push(reveal(node.body));
      else walk(node.body);
    }
  };
  walk(parseCloze(source));
  return out;
}

export function clozeNumbers(source: string): number[] {
  const found = new Set<number>();
  const walk = (nodes: ClozeNode[]) => {
    for (const node of nodes) {
      if (typeof node === "string") continue;
      found.add(node.n);
      walk(node.body);
    }
  };
  walk(parseCloze(source));
  return [...found].sort((a, b) => a - b);
}
