import { clozeAnswers, clozeNumbers, clozeQuestion, clozeRevealed } from "@/lib/anki/cloze";
import { htmlToText } from "@/lib/anki/text";
import { DECK_LIMITS } from "@/lib/srs/types";

/**
 * Cards typed or pasted as text: one card per line, "question | answer | optional note". The separator can also be a
 * tab (what Excel, Google Sheets and Anki's "export as plain text" produce), a semicolon, or, in a file that has no
 * other, a comma. Same idea as the test import: the teacher sees at once what was read and what was left out.
 *
 * An export from Anki ("Notes in Plain Text") is read as Anki wrote it: the `#separator:`, `#html:` and `#… column:`
 * lines at its top say how the rest is laid out, fields may be quoted and may hold line breaks, and a Cloze note
 * becomes one card for each of its gaps.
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
  /** Cards (or lines) that held a card but could not be used. */
  skipped: number;
  /** Pictures and sounds that were in the text and are not carried over (only counted where the text is HTML). */
  media: { images: number; sounds: number };
}

const SEPARATORS = ["\t", "|", ";"] as const;
const NAMES: Record<string, string> = { tab: "\t", comma: ",", semicolon: ";", colon: ":", pipe: "|", space: " " };
/** A quoted field longer than this is not taken for one: a stray quote must not swallow the rest of the file. */
const MAX_QUOTED = 4000;
const CLOZE = /\{\{c\d+::/;

/** Anki exports keep a little HTML; text typed here seldom has any. Only the usual formatting is removed. */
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

/** Two cards with the same key are the same card (case and spacing do not matter). */
export const cardKey = (front: string, back: string) => `${front.toLowerCase().replace(/\s+/g, " ")}\u0000${back.toLowerCase().replace(/\s+/g, " ")}`;

/* -------------------------------------------------------------------------- */
/* The lines at the top                                                        */
/* -------------------------------------------------------------------------- */

interface Layout {
  /** What separates the fields; `null` when the file does not say, and each line is looked at by itself. */
  separator: string | null;
  html: boolean | null;
  /** 0-based positions of the columns that are not fields. */
  meta: Set<number>;
  /** The column that holds the name of the note type, or the name itself when the header gives one for every row. */
  notetype: number | null;
  notetypeName: string;
}

/** The lines Anki writes at the top of an export (and reads at the top of an import). Any other line is a card. */
const HEADER = /^#\s*(separator|html|columns|(?:guid|notetype|deck|tags) column|guid|notetype|deck|tags)\s*:(.*)$/i;

/** Reads `#key:value` lines from the start; `body` is where the text begins and `line` the number of its first line. */
function readHeader(text: string): { layout: Layout; body: number; line: number } {
  const layout: Layout = { separator: null, html: null, meta: new Set(), notetype: null, notetypeName: "" };
  let at = 0;
  let line = 1;
  while (at < text.length) {
    const end = text.indexOf("\n", at);
    const row = text.slice(at, end < 0 ? text.length : end);
    const match = HEADER.exec(row);
    if (row.trim() && !match) break;
    if (match) {
      const key = match[1]!.toLowerCase();
      const value = match[2]!.trim();
      const column = /^\d+$/.test(value) && Number(value) >= 1 ? Number(value) - 1 : null;
      if (key === "separator") layout.separator = NAMES[value.toLowerCase()] ?? (value.length === 1 ? value : layout.separator);
      else if (key === "html") layout.html = value.toLowerCase() === "true";
      else if (key === "notetype") layout.notetypeName = value;
      else if (column !== null && key.endsWith(" column")) {
        layout.meta.add(column);
        if (key === "notetype column") layout.notetype = column;
      }
    }
    at = end < 0 ? text.length : end + 1;
    line++;
  }
  return { layout, body: at, line };
}

/* -------------------------------------------------------------------------- */
/* Records and fields                                                          */
/* -------------------------------------------------------------------------- */

/** The quote that closes the one at `open`, or -1 if this is no quoted field (so the quote is just a character). */
function closingQuote(text: string, open: number, separator: string, multiline: boolean): number {
  const limit = Math.min(text.length, open + MAX_QUOTED);
  for (let k = open + 1; k < limit; k++) {
    const c = text[k];
    if (c === "\n" && !multiline) return -1;
    if (c !== '"') continue;
    if (text[k + 1] === '"') {
      k++;
      continue;
    }
    // A quote that closes a field is followed by the end of the field; anything else means it was inside the text.
    return k + 1 >= text.length || text[k + 1] === "\n" || text.startsWith(separator, k + 1) ? k : -1;
  }
  return -1;
}

/** One record: the fields up to the next line break that is not inside quotes. */
function readRecord(text: string, from: number, separator: string, multiline: boolean): { fields: string[]; next: number } {
  const fields: string[] = [];
  let i = from;
  for (;;) {
    if (text[i] === '"') {
      const close = closingQuote(text, i, separator, multiline);
      if (close >= 0) {
        fields.push(text.slice(i + 1, close).replace(/""/g, '"'));
        i = close + 1;
        if (i >= text.length || text[i] === "\n") return { fields, next: i + 1 };
        i += separator.length;
        continue;
      }
    }
    let j = i;
    while (j < text.length && text[j] !== "\n" && !text.startsWith(separator, j)) j++;
    fields.push(text.slice(i, j));
    if (j >= text.length || text[j] === "\n") return { fields, next: j + 1 };
    i = j + separator.length;
  }
}

/* -------------------------------------------------------------------------- */
/* Turning a record into cards                                                 */
/* -------------------------------------------------------------------------- */

/** Anki's stock note types say whether they make a second card, turned the other way round. */
const REVERSED_ALWAYS = /and reversed card/i;
const REVERSED_IF_FILLED = /optional reversed/i;

export function parseCards(source: string): ImportResult {
  const text = source.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  const { layout, body, line: firstLine } = readHeader(text);
  const cards: ParsedCard[] = [];
  const issues: ImportIssue[] = [];
  const media = { images: 0, sounds: 0 };
  const seen = new Set<string>();
  let skipped = 0;

  /** How a field's text is made plain: as HTML where the file says so, as it is where it says it is not. */
  const clean = (field: string): string => {
    if (layout.html === false) return field.trim();
    if (layout.html === true) {
      const result = htmlToText(field);
      media.images += result.images;
      media.sounds += result.sounds;
      return result.text;
    }
    return plain(field);
  };

  const add = (front: string, back: string, extra: string, line: number, excerpt: string) => {
    const skip = (kind: ImportIssueKind) => {
      skipped++;
      issues.push({ line, kind, excerpt });
    };
    if (!front) return skip("no-front");
    if (!back) return skip("no-back");
    if (front.length > DECK_LIMITS.front || back.length > DECK_LIMITS.back || extra.length > DECK_LIMITS.extra) return skip("too-long");
    const key = cardKey(front, back);
    if (seen.has(key)) return skip("duplicate");
    seen.add(key);
    cards.push({ front, back, ...(extra ? { extra } : {}) });
  };

  const record = (fields: string[], notetype: string, line: number, raw: string, glue: string) => {
    const excerpt = raw.length > 60 ? `${raw.slice(0, 57)}…` : raw;
    const [first = "", second = "", ...more] = fields;

    if (CLOZE.test(first) || (notetype && /cloze/i.test(notetype) && first)) {
      // A cloze note: one card for each gap, the whole sentence (and the "extra" field, which is `second`) as the note.
      const numbers = clozeNumbers(first);
      if (!numbers.length) return add("", "", "", line, excerpt);
      const whole = clean(clozeRevealed(first));
      for (const n of numbers) {
        const hidden = clozeAnswers(first, n).map(clean).filter(Boolean);
        add(clean(clozeQuestion(first, n)), hidden.join("; "), [whole, clean(second)].filter(Boolean).join("\n"), line, excerpt);
      }
      return;
    }

    const front = clean(first);
    const back = clean(second);
    const optional = REVERSED_IF_FILLED.test(notetype);
    // Of "Basic (optional reversed card)" the third field is the switch ("y"), not a note.
    const note = optional ? "" : more.map(clean).filter(Boolean).join(glue);
    add(front, back, note, line, excerpt);
    if (front && back && (REVERSED_ALWAYS.test(notetype) || (optional && clean(more[0] ?? "")))) add(back, front, "", line, excerpt);
  };

  if (layout.separator !== null || layout.html !== null || layout.meta.size || layout.notetypeName) {
    // Anki's own layout: one separator for the whole file, quoted fields, records that may run over several lines.
    const separator = layout.separator ?? "\t";
    let line = firstLine;
    for (let at = body; at < text.length; ) {
      const { fields, next } = readRecord(text, at, separator, true);
      const raw = text.slice(at, next).trim();
      if (raw) {
        const notetype = layout.notetype === null ? layout.notetypeName : (fields[layout.notetype] ?? "").trim();
        const own = fields.filter((_, i) => !layout.meta.has(i));
        record(own, notetype, line, raw.replace(/\s*\n\s*/g, " "), "\n");
      }
      line += text.slice(at, next).split("\n").length - 1;
      at = next;
    }
  } else {
    // Text with no layout: each line decides for itself, and a card is a single line.
    const lines = text.slice(body).split("\n");
    const commaFile = !lines.some((l) => SEPARATORS.some((s) => l.includes(s))) && lines.some((l) => l.includes(","));
    lines.forEach((rawLine, index) => {
      const row = rawLine.trim();
      if (!row) return;
      const line = firstLine + index;
      const separator = SEPARATORS.find((s) => row.includes(s)) ?? (commaFile && row.includes(",") ? "," : null);
      if (!separator) {
        // One column is enough for a cloze note.
        if (CLOZE.test(row)) return record([row], "", line, row, " | ");
        skipped++;
        issues.push({ line, kind: "no-separator", excerpt: row.length > 60 ? `${row.slice(0, 57)}…` : row });
        return;
      }
      record(readRecord(row, 0, separator, false).fields, "", line, row, ` ${separator === "\t" ? "|" : separator} `);
    });
  }

  return { cards, issues, skipped, media };
}
