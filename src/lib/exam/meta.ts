// Topic and explanation lines of the teachers' plain-text format. Each is a line of its own that starts with a word
// naming it, so the markers of the main format (? + - and the legacy @ #) keep their meaning:
//
//   Topic: Endocrine system            from here on, the questions below belong to this topic (until the next Topic line)
//   ?Which organ makes insulin?
//   +Pancreas
//   -Liver
//   Explanation: Beta cells of the islets    belongs to the question above it; wrapped lines are part of it
//   make insulin.
//
// The word is one of the names below, in any letter case, followed by a colon. "Topic:" with nothing after it ends the
// current topic. The lines are blanked in the copy handed to the rest of the importer, so line numbers stay those of
// the file and the question parsers never see them.

import { LIMITS } from './limits';
import { clean, excerptOf } from './parser';

const TOPIC = /^(?:topic|тема|мавзуъ|мавзӯъ|mavzu)\s*[:：]\s*(.*)$/iu;
const EXPLANATION = /^(?:explanation|объяснение|пояснение|шарҳ|izoh|tushuntirish)\s*[:：]\s*(.*)$/iu;

export interface MetaIssue {
  /** `ignored-line`: an explanation with no question above it. `meta-trimmed`: a text was cut to its limit. */
  kind: 'ignored-line' | 'meta-trimmed';
  /** 1-based line in the file. */
  line: number;
  excerpt: string;
}

export interface MetaPass {
  /** The file's lines with every topic and explanation line blanked. */
  lines: string[];
  /** The topic in force for a question that starts on this 0-based line. */
  topicAt: (line: number) => string | undefined;
  /** 0-based line of a question → its explanation. */
  explanationOf: (line: number) => string | undefined;
  issues: MetaIssue[];
}

const isQuestionStart = (s: string, legacy: boolean) => (legacy ? s.startsWith('@') : s.startsWith('?'));
const isOptionStart = (s: string, legacy: boolean) => (legacy ? s.startsWith('#') : s.startsWith('+') || s.startsWith('-'));

export function extractMeta(source: readonly string[], legacy: boolean): MetaPass {
  const lines = source.slice();
  const topics: Array<string | undefined> = new Array(lines.length).fill(undefined);
  const explanations = new Map<number, string>();
  const issues: MetaIssue[] = [];
  let topic: string | undefined;
  let question = -1; // 0-based line of the last question start

  const fit = (text: string, max: number, at: number) => {
    if (text.length <= max) return text;
    issues.push({ kind: 'meta-trimmed', line: at + 1, excerpt: excerptOf(text) });
    return text.slice(0, max).trimEnd();
  };

  for (let i = 0; i < lines.length; i++) {
    topics[i] = topic;
    const s = source[i]!.trim();
    if (isQuestionStart(s, legacy)) {
      question = i;
      continue;
    }

    const t = TOPIC.exec(s);
    if (t) {
      lines[i] = '';
      const name = clean(t[1]!);
      topic = name ? fit(name, LIMITS.topic, i) : undefined;
      continue;
    }

    const e = EXPLANATION.exec(s);
    if (!e) continue;
    lines[i] = '';
    const parts = [clean(e[1]!)];
    let j = i + 1;
    for (; j < source.length; j++) {
      const next = source[j]!.trim();
      if (!next || isQuestionStart(next, legacy) || isOptionStart(next, legacy) || TOPIC.test(next) || EXPLANATION.test(next)) break;
      parts.push(clean(next));
      lines[j] = '';
      topics[j] = topic;
    }
    const text = fit(parts.filter(Boolean).join('\n'), LIMITS.explanation, i);
    if (question < 0) issues.push({ kind: 'ignored-line', line: i + 1, excerpt: excerptOf(text || s) });
    else if (text) explanations.set(question, explanations.has(question) ? `${explanations.get(question)}\n${text}` : text);
    i = j - 1;
  }

  return { lines, topicAt: (line) => topics[line], explanationOf: (line) => explanations.get(line), issues };
}
