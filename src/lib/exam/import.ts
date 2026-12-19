// Ported from javo787/active_study. Reads a teacher's text into exam questions: choice questions and open ones, in one file.
//
//   ?Which organ pumps the blood?          a choice question: at least one wrong option (-) and a right one (+)
//   -Liver
//   +Heart
//   -Lung
//
//   ?Describe how aspirin works.           an open question: the student types the answer.
//   +It blocks COX-1 and COX-2, so          "+" is the reference answer (the teacher's own key; it may wrap
//   less thromboxane A2 is made.            onto more lines). Students never see it before the exam is graded.
//
//   ?What is homeostasis?                  an open question without a reference answer: also fine.
//
// A question with only "+" lines (no "-") cannot be a choice question, so it is an open one. The legacy markers
// @ (question), # (option) and #& (right option) work the same way. The mode can be forced: "choice" reads
// everything as choice questions, "open" reads everything as open ones.
//
// Two more kinds of line can sit anywhere: "Topic: Endocrine system" (the questions below belong to that topic until the
// next Topic line) and "Explanation: …" (belongs to the question above it; shown to students with the right answers).
// See meta.ts. Files without them read exactly as before.
//
// Choice blocks go through the forgiving parser of the student Assistant (inline options, "&" marks, wrapped lines),
// so a file that works there works here. Nothing is dropped silently: what cannot be used is reported as an issue.

import {
  clean,
  decodeTextFile,
  excerptOf,
  hasContent,
  isLegacyFormat,
  parseBankText,
  splitInlineOptions,
} from './parser';
import type { IssueKind as BankIssueKind } from './parser';
import { LIMITS } from './limits';
import { extractMeta } from './meta';

export { decodeTextFile };

export type ImportMode = 'auto' | 'choice' | 'open';

export type ImportIssueKind =
  | BankIssueKind
  /** Several right options are marked on a choice question; the first one is used. The question is kept. */
  | 'multiple-correct'
  /** Skipped: a text is longer than the limit (a sign that the file is broken at this point). */
  | 'too-long'
  /** A topic or an explanation was longer than its limit and was cut. The question is kept. */
  | 'meta-trimmed';

export interface ImportIssue {
  kind: ImportIssueKind;
  /** 1-based line in the file. */
  line: number;
  /** Start of the question or of the line concerned. */
  excerpt: string;
  /** True when the question was left out of the result. */
  skipped: boolean;
}

export interface ImportedMeta {
  /** The topic the question belongs to; absent when the file names none. */
  topic?: string;
  /** Why the right answer is right; absent when the file gives none. */
  explanation?: string;
}

export interface ImportedChoice extends ImportedMeta {
  kind: 'choice';
  text: string;
  options: string[];
  /** Index into `options`. */
  correctOption: number;
  line: number;
}

export interface ImportedOpen extends ImportedMeta {
  kind: 'open';
  text: string;
  /** The teacher's reference answer; null when the file has none. */
  reference: string | null;
  line: number;
}

export type ImportedQuestion = ImportedChoice | ImportedOpen;

export interface ImportCounts {
  choice: number;
  open: number;
  /** Open questions that come with a reference answer. */
  openWithReference: number;
}

export interface ImportResult {
  /** Questions that can be used, in file order. */
  questions: ImportedQuestion[];
  issues: ImportIssue[];
  /** Question blocks found in the file (before skipping). */
  total: number;
  skipped: number;
  duplicates: number;
  counts: ImportCounts;
}

export interface ImportOptions {
  /** Default 'auto'. */
  mode?: ImportMode;
  /** Drop a question identical to an earlier one. Default true. */
  dedupe?: boolean;
}

type Sign = '+' | '-';

interface Block {
  /** 0-based index of the question line. */
  start: number;
  /** 0-based, exclusive. */
  end: number;
}

const isQuestionStart = (s: string, legacy: boolean) => (legacy ? s.startsWith('@') : s.startsWith('?'));

/** Same cleaning as the Assistant parser: no "?" marker, no leading dots, no "12." numbering the app shows itself. */
const questionText = (s: string) =>
  clean(
    s
      .slice(1)
      .replace(/^[.\s]+/, '')
      .replace(/^\d+\s*[.)]\s+/, ''),
  );

function findBlocks(lines: string[], legacy: boolean): Block[] {
  const starts: number[] = [];
  lines.forEach((raw, i) => {
    if (isQuestionStart(raw.trim(), legacy)) starts.push(i);
  });
  return starts.map((start, k) => ({ start, end: k + 1 < starts.length ? starts[k + 1] : lines.length }));
}

/** The options an option line holds: one, several for an inline line ("-a. +b -c"), none for any other line. */
function optionsOf(trimmed: string, legacy: boolean): { sign: Sign; text: string }[] {
  if (legacy) {
    const m = /^#\s*(&?)\s*(.*)$/.exec(trimmed);
    return m ? [{ sign: m[1] === '&' ? '+' : '-', text: clean(m[2]) }] : [];
  }
  if (!/^[+-]/.test(trimmed)) return [];
  return (splitInlineOptions(trimmed) ?? [trimmed]).map(part => {
    const m = /^([+-])\s*(&?)\s*(.*)$/.exec(part)!;
    return { sign: m[1] === '+' || m[2] === '&' ? '+' : '-', text: clean(m[3]) };
  });
}

/** Does the line start with an option marker (+ - or # #&)? Used to find where a question text ends. */
function startsWithMarker(trimmed: string, legacy: boolean): boolean {
  return legacy ? trimmed.startsWith('#') : trimmed.startsWith('+') || trimmed.startsWith('-');
}

/** A choice question needs a wrong option; a block with only "+" lines (or none at all) is an open question. */
function classify(blockLines: string[], legacy: boolean): 'choice' | 'open' {
  let wrong = 0;
  for (let i = 1; i < blockLines.length; i++) {
    for (const option of optionsOf(blockLines[i].trim(), legacy)) {
      if (option.text && option.sign === '-') wrong++;
    }
  }
  return wrong === 0 ? 'open' : 'choice';
}

/**
 * The text of an open question is its first line plus any lines before the first marker. From the first marker on,
 * everything is the reference answer: "+" is dropped, other lines are kept as they are (a "-" bullet stays a bullet),
 * and the line breaks of the file stay, so a numbered or bulleted key still reads as one.
 */
function parseOpenBlock(blockLines: string[], legacy: boolean): { text: string; reference: string | null } {
  let text = questionText(blockLines[0].trim());
  const reference: string[] = [];
  let inReference = false;

  for (let i = 1; i < blockLines.length; i++) {
    const t = blockLines[i].trim();
    if (!t) continue;

    if (!inReference) {
      if (!startsWithMarker(t, legacy)) {
        if (hasContent(t)) text = clean(`${text} ${t}`);
        continue;
      }
      inReference = true;
      const first = legacy ? t.replace(/^#\s*&?\s*/, '') : t.replace(/^[+-]\s*&?\s*/, '');
      if (hasContent(first)) reference.push(clean(first));
      continue;
    }

    let line: string;
    if (legacy) line = t.replace(/^#\s*&?\s*/, '');
    else if (t.startsWith('+')) line = t.replace(/^\+\s*&?\s*/, '');
    else line = t; // "-" stays: it is a bullet of the key here
    if (hasContent(line)) reference.push(clean(line));
  }

  return { text, reference: reference.length > 0 ? reference.join('\n') : null };
}

const openKey = (text: string) => text.toLowerCase();

export function parseImport(raw: string, options: ImportOptions = {}): ImportResult {
  const mode = options.mode ?? 'auto';
  const dedupe = options.dedupe ?? true;
  const source = raw.replace(/^﻿/, '').split(/\r\n|\r|\n/);
  const legacy = isLegacyFormat(source);
  // Topic and explanation lines are taken out first (blanked, so line numbers stay): nothing below has to know them.
  const meta = extractMeta(source, legacy);
  const lines = meta.lines;
  const blocks = findBlocks(lines, legacy);
  const metaOf = (start: number): ImportedMeta => {
    const topic = meta.topicAt(start);
    const explanation = meta.explanationOf(start);
    return { ...(topic ? { topic } : {}), ...(explanation ? { explanation } : {}) };
  };

  const questions: ImportedQuestion[] = [];
  const issues: ImportIssue[] = [];
  let total = 0;
  let skipped = 0;
  let duplicates = 0;

  const note = (kind: ImportIssueKind, line: number, text: string, wasSkipped: boolean) =>
    issues.push({ kind, line, excerpt: excerptOf(text), skipped: wasSkipped });

  for (const m of meta.issues) note(m.kind, m.line, m.excerpt, false);

  // Open blocks are read here; their lines are blanked in the copy given to the choice parser, so line numbers
  // stay those of the file and the choice parser never sees them.
  const masked = lines.slice();
  const seenOpen = new Set<string>();

  for (const block of blocks) {
    const blockLines = lines.slice(block.start, block.end);
    const kind = mode === 'auto' ? classify(blockLines, legacy) : mode;
    if (kind !== 'open') continue;

    for (let j = block.start; j < block.end; j++) masked[j] = '';
    total++;
    const line = block.start + 1;
    const { text, reference } = parseOpenBlock(blockLines, legacy);

    if (!text) {
      skipped++;
      note('no-text', line, '(no text)', true);
      continue;
    }
    if (text.length > LIMITS.question || (reference?.length ?? 0) > LIMITS.reference) {
      skipped++;
      note('too-long', line, text, true);
      continue;
    }
    const key = openKey(text);
    if (seenOpen.has(key)) {
      duplicates++;
      if (dedupe) {
        skipped++;
        note('duplicate', line, text, true);
        continue;
      }
    }
    seenOpen.add(key);
    questions.push({ kind: 'open', text, reference, line, ...metaOf(block.start) });
  }

  const bank = parseBankText(masked.join('\n'), { dedupe, legacy });
  total += bank.total;
  skipped += bank.skipped;
  duplicates += bank.duplicates;
  issues.push(...bank.issues);

  for (const q of bank.questions) {
    if (q.text.length > LIMITS.question || q.options.some(o => o.text.length > LIMITS.option)) {
      skipped++;
      note('too-long', q.line, q.text, true);
      continue;
    }
    const right = q.options.flatMap((o, i) => (o.correct ? [i] : []));
    if (right.length > 1) note('multiple-correct', q.line, q.text, false);
    questions.push({
      kind: 'choice',
      text: q.text,
      options: q.options.map(o => o.text),
      correctOption: right[0],
      line: q.line,
      ...metaOf(q.line - 1),
    });
  }

  questions.sort((a, b) => a.line - b.line);
  issues.sort((a, b) => a.line - b.line);

  const open = questions.filter((q): q is ImportedOpen => q.kind === 'open');
  const counts: ImportCounts = {
    choice: questions.length - open.length,
    open: open.length,
    openWithReference: open.filter(q => q.reference !== null).length,
  };

  return { questions, issues, total, skipped, duplicates, counts };
}
