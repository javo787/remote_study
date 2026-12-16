import { DECK_LIMITS } from "@/lib/srs/types";

/**
 * Cards typed or pasted as text: one card per line, "question | answer | optional note". The separator can also be a
 * tab (what Excel, Google Sheets and Anki's "export as plain text" produce) or a semicolon. Same idea as the test
 * import: the teacher sees at once what was read and what was left out.
 */
export interface ParsedCard {
  front: string;
  back: string;
  extra?: string;
}

export type ImportIssueKind = "no-separator" | "no-front" | "no-back" | "too-long" | "duplicate";

export interface ImportIssue {
  line: number;
  kind: ImportIssueKind;
  excerpt: string;
}

export interface ImportResult {
  cards: ParsedCard[];
  issues: ImportIssue[];
  /** Lines that held a card but could not be used. */
  skipped: number;
}

const SEPARATORS = ["\t", "|", ";"] as const;
/** Anki writes lines like "#separator:tab" at the top of a plain-text export. */
const ANKI_HEADER = /^#(?:separator|html|guid column|notetype|deck|tags|columns|notetype column|deck column|tags column)\b/i;

/** Anki exports keep a little HTML; the cards here are plain text. */
function plain(text: string): string {
  return text
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/?(?:b|i|u|em|strong|div|span|p|font)\b[^>]*>/gi, "")
    .replace(/&nbsp;/gi, " ")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&amp;/gi, "&")
    .trim();
}

/** Splits into at most three parts; whatever is left after the second separator stays in the third. */
function split(line: string, separator: string): string[] {
  const parts: string[] = [];
  let rest = line;
  while (parts.length < 2) {
    const at = rest.indexOf(separator);
    if (at < 0) break;
    parts.push(rest.slice(0, at));
    rest = rest.slice(at + separator.length);
  }
  parts.push(rest);
  return parts;
}

/** Two cards with the same key are the same card (case and spacing do not matter). */
export const cardKey = (front: string, back: string) => `${front.toLowerCase().replace(/\s+/g, " ")}\u0000${back.toLowerCase().replace(/\s+/g, " ")}`;

export function parseCards(source: string): ImportResult {
  const cards: ParsedCard[] = [];
  const issues: ImportIssue[] = [];
  const seen = new Set<string>();
  let skipped = 0;

  source.split(/\r?\n/).forEach((raw, index) => {
    const line = raw.trim();
    if (!line || ANKI_HEADER.test(line)) return;
    const at = index + 1;
    const excerpt = line.length > 60 ? `${line.slice(0, 57)}…` : line;
    const skip = (kind: ImportIssueKind) => {
      skipped++;
      issues.push({ line: at, kind, excerpt });
    };

    const separator = SEPARATORS.find((s) => line.includes(s));
    if (!separator) return skip("no-separator");
    const [a = "", b = "", c = ""] = split(line, separator).map(plain);
    if (!a) return skip("no-front");
    if (!b) return skip("no-back");
    if (a.length > DECK_LIMITS.front || b.length > DECK_LIMITS.back || c.length > DECK_LIMITS.extra) return skip("too-long");
    const key = cardKey(a, b);
    if (seen.has(key)) return skip("duplicate");
    seen.add(key);
    cards.push({ front: a, back: b, ...(c ? { extra: c } : {}) });
  });

  return { cards, issues, skipped };
}
