import { describe, it, expect } from 'vitest';
import { parseImport, type ImportedChoice, type ImportedOpen } from './import';
import { LIMITS } from './limits';

const choice = (q: { kind: string }) => q as ImportedChoice;
const open = (q: { kind: string }) => q as ImportedOpen;

describe('parseImport: choice questions (the format that always worked)', () => {
  const file = [
    '?What is the capital of France?',
    '-London',
    '-Berlin',
    '+Paris',
    '-Madrid',
    '',
    '?2 + 2 = ?',
    '+4',
    '-5',
  ].join('\n');

  it('reads the questions, the options and the index of the right one', () => {
    const r = parseImport(file);
    expect(r.questions).toHaveLength(2);
    expect(choice(r.questions[0])).toMatchObject({
      kind: 'choice',
      text: 'What is the capital of France?',
      options: ['London', 'Berlin', 'Paris', 'Madrid'],
      correctOption: 2,
      line: 1,
    });
    expect(choice(r.questions[1])).toMatchObject({ options: ['4', '5'], correctOption: 0, line: 7 });
    expect(r.counts).toEqual({ choice: 2, open: 0, openWithReference: 0 });
    expect(r.total).toBe(2);
    expect(r.skipped).toBe(0);
    expect(r.issues).toEqual([]);
  });

  it('reads the legacy @ / # / #& markers', () => {
    const r = parseImport('@What is 2 + 2?\n# 3\n#& 4\n# 5\n# 22\n');
    expect(r.questions).toHaveLength(1);
    expect(choice(r.questions[0])).toMatchObject({ options: ['3', '4', '5', '22'], correctOption: 1 });
  });

  it('skips a choice question with no right option or with one option, and says so', () => {
    const r = parseImport('?No right one\n-a\n-b\n\n?Single\n-only\n\n?Fine\n-x\n+y\n');
    expect(r.questions.map(q => q.text)).toEqual(['Fine']);
    expect(r.issues.filter(i => i.skipped).map(i => [i.kind, i.line])).toEqual([
      ['no-correct', 1],
      ['few-options', 5],
    ]);
    expect(r.skipped).toBe(2);
    expect(r.total).toBe(3);
  });

  it('keeps a question with several right options, uses the first and warns', () => {
    const r = parseImport('?Two right\n+a\n+b\n-c\n');
    expect(choice(r.questions[0]).correctOption).toBe(0);
    expect(r.issues).toEqual([{ kind: 'multiple-correct', line: 1, excerpt: 'Two right', skipped: false }]);
    expect(r.skipped).toBe(0);
  });

  it('reads options written on one line and "&" marks like the Assistant does', () => {
    const r = parseImport('?Pick one\n-one. +two -three\n');
    expect(choice(r.questions[0])).toMatchObject({ options: ['one.', 'two', 'three'], correctOption: 1 });
    const r2 = parseImport('?Pick\n- &Kung Fu Tzu;\n- Lao Tzu\n');
    expect(choice(r2.questions[0])).toMatchObject({ correctOption: 0 });
  });

  it('removes an identical question once, and keeps both when asked not to', () => {
    const twice = '?Same\n+a\n-b\n\n?Same\n+a\n-b\n';
    const r = parseImport(twice);
    expect(r.questions).toHaveLength(1);
    expect(r.duplicates).toBe(1);
    expect(r.issues.map(i => i.kind)).toEqual(['duplicate']);
    const keep = parseImport(twice, { dedupe: false });
    expect(keep.questions).toHaveLength(2);
    expect(keep.duplicates).toBe(1);
  });

  it('skips a question or an option over the length limits', () => {
    const longText = 'x'.repeat(LIMITS.question + 1);
    const longOption = 'y'.repeat(LIMITS.option + 1);
    const r = parseImport(`?${longText}\n+a\n-b\n\n?Ok\n+${longOption}\n-b\n\n?Fine\n+a\n-b\n`);
    expect(r.questions.map(q => q.text)).toEqual(['Fine']);
    expect(r.issues.filter(i => i.kind === 'too-long').map(i => i.line)).toEqual([1, 5]);
    expect(r.skipped).toBe(2);
  });
});

describe('parseImport: open questions', () => {
  it('a "?" line with a "+" line is an open question with a reference answer', () => {
    const r = parseImport('?Name the heart chambers.\n+Two atria and two ventricles.\n');
    expect(r.questions).toHaveLength(1);
    expect(open(r.questions[0])).toEqual({
      kind: 'open',
      text: 'Name the heart chambers.',
      reference: 'Two atria and two ventricles.',
      line: 1,
    });
    expect(r.counts).toEqual({ choice: 0, open: 1, openWithReference: 1 });
  });

  it('a "?" line alone is an open question without a reference; that is not an error', () => {
    const r = parseImport('?What is homeostasis?\n');
    expect(open(r.questions[0])).toMatchObject({ text: 'What is homeostasis?', reference: null });
    expect(r.counts).toEqual({ choice: 0, open: 1, openWithReference: 0 });
    expect(r.issues).toEqual([]);
    expect(r.skipped).toBe(0);
  });

  it('keeps the line breaks of a reference that runs over several lines', () => {
    const r = parseImport('?Describe the steps.\n+1) Wash hands\n2) Put on gloves\n3) Disinfect\n');
    expect(open(r.questions[0]).reference).toBe('1) Wash hands\n2) Put on gloves\n3) Disinfect');
  });

  it('a wrapped reference with sentences ending in full stops stays one reference (not options)', () => {
    const r = parseImport('?Why?\n+Because A is true.\nAlso B is true.\nAnd C.\n');
    expect(open(r.questions[0]).reference).toBe('Because A is true.\nAlso B is true.\nAnd C.');
    expect(r.counts.choice).toBe(0);
  });

  it('joins a question text that runs over several lines with spaces', () => {
    const r = parseImport('?A 45-year-old man comes to the clinic\nwith chest pain after exercise.\nWhat is the diagnosis?\n+Stable angina.\n');
    expect(open(r.questions[0]).text).toBe(
      'A 45-year-old man comes to the clinic with chest pain after exercise. What is the diagnosis?',
    );
    expect(open(r.questions[0]).reference).toBe('Stable angina.');
  });

  it('several "+" lines and no "-" line: still an open question, one reference line each', () => {
    const r = parseImport('?Name two enzymes.\n+Amylase\n+Lipase\n');
    expect(r.counts).toEqual({ choice: 0, open: 1, openWithReference: 1 });
    expect(open(r.questions[0]).reference).toBe('Amylase\nLipase');
  });

  it('is not confused by the ? inside the text, an empty "+", or stray dots', () => {
    const r = parseImport('?Is it A or B?\n+\n.\n');
    expect(open(r.questions[0])).toMatchObject({ text: 'Is it A or B?', reference: null });
  });

  it('strips the number the app shows itself, like the Assistant parser', () => {
    const r = parseImport('?12. Define sepsis.\n+A life-threatening organ dysfunction.\n');
    expect(open(r.questions[0]).text).toBe('Define sepsis.');
  });

  it('skips an open question with no text, and one that is far too long', () => {
    const r = parseImport(`?\n+orphan reference\n\n?${'z'.repeat(LIMITS.question + 1)}\n\n?Reference too long\n+${'r'.repeat(LIMITS.reference + 1)}\n`);
    expect(r.questions).toHaveLength(0);
    expect(r.issues.map(i => [i.kind, i.line, i.skipped])).toEqual([
      ['no-text', 1, true],
      ['too-long', 4, true],
      ['too-long', 6, true],
    ]);
    expect(r.skipped).toBe(3);
    expect(r.total).toBe(3);
  });

  it('removes an open question asked twice (the reference does not make it a different question)', () => {
    const r = parseImport('?Define sepsis.\n+A\n\n?define   SEPSIS.\n+B\n');
    expect(r.questions).toHaveLength(1);
    expect(r.duplicates).toBe(1);
    expect(parseImport('?Define sepsis.\n\n?Define sepsis.\n', { dedupe: false }).questions).toHaveLength(2);
  });

  it('reads Russian and Tajik text', () => {
    const r = parseImport('?Опишите механизм действия аспирина.\n+Необратимо блокирует ЦОГ.\n\n?Ҷигар чӣ вазифаҳо дорад?\n');
    expect(r.questions.map(q => q.text)).toEqual(['Опишите механизм действия аспирина.', 'Ҷигар чӣ вазифаҳо дорад?']);
  });

  it('reads the legacy markers: @ question, #& reference', () => {
    const r = parseImport('@Define sepsis.\n#&Organ dysfunction caused by infection.\n\n@Define shock.\n');
    expect(r.questions.map(q => [q.kind, q.text])).toEqual([
      ['open', 'Define sepsis.'],
      ['open', 'Define shock.'],
    ]);
    expect(open(r.questions[0]).reference).toBe('Organ dysfunction caused by infection.');
  });
});

describe('parseImport: a file with both kinds', () => {
  const file = [
    'Cardiology, midterm', // a header before the first question
    '?Which valve is between the left atrium and the left ventricle?',
    '-Aortic',
    '+Mitral',
    '-Tricuspid',
    '',
    '?Describe the cardiac cycle.',
    '+Atrial systole, ventricular systole, then diastole.',
    '',
    '?What is the Frank-Starling law?',
    '',
    '?Which vessel carries oxygenated blood to the body?',
    '+Aorta',
    '-Vena cava',
  ].join('\n');

  it('tells the kinds apart, keeps file order and the line of every question', () => {
    const r = parseImport(file);
    expect(r.questions.map(q => [q.kind, q.line])).toEqual([
      ['choice', 2],
      ['open', 7],
      ['open', 10],
      ['choice', 12],
    ]);
    expect(r.counts).toEqual({ choice: 2, open: 2, openWithReference: 1 });
    expect(r.total).toBe(4);
    expect(r.skipped).toBe(0);
  });

  it('reports the header as an ignored line, at its own line', () => {
    const r = parseImport(file);
    expect(r.issues).toEqual([{ kind: 'ignored-line', line: 1, excerpt: 'Cardiology, midterm', skipped: false }]);
  });

  it('reads CRLF files with a BOM the same way', () => {
    const r = parseImport(`﻿${file.replace(/\n/g, '\r\n')}`);
    expect(r.questions.map(q => q.line)).toEqual([2, 7, 10, 12]);
  });

  it('a header with an @ does not turn a ?-file into a legacy one', () => {
    const r = parseImport('@mail: someone\n?Describe X.\n+Y.\n');
    expect(r.questions.map(q => [q.kind, q.text])).toEqual([['open', 'Describe X.']]);
  });
});

describe('parseImport: the mode can be forced', () => {
  const file = '?Q1\n+Right\n-Wrong\n\n?Q2\n+Key\n\n?Q3\n';

  it('"choice" reads every block as a choice question (open blocks are reported, as before)', () => {
    const r = parseImport(file, { mode: 'choice' });
    expect(r.questions.map(q => q.text)).toEqual(['Q1']);
    expect(r.issues.filter(i => i.skipped).map(i => [i.kind, i.line])).toEqual([
      ['few-options', 5],
      ['few-options', 8],
    ]);
  });

  it('"open" reads every block as an open question, so a list written with "-" stays a list', () => {
    const r = parseImport('?List the layers.\n+Epidermis\n-Dermis\n-Hypodermis\n\n?Define skin.\n', { mode: 'open' });
    expect(r.counts).toEqual({ choice: 0, open: 2, openWithReference: 1 });
    expect(open(r.questions[0]).reference).toBe('Epidermis\n-Dermis\n-Hypodermis');
  });

  it('"open" still reports the lines before the first question', () => {
    const r = parseImport('Header\n?Q\n+K\n', { mode: 'open' });
    expect(r.issues).toEqual([{ kind: 'ignored-line', line: 1, excerpt: 'Header', skipped: false }]);
  });

  it('"auto" is the default', () => {
    expect(parseImport(file).counts).toEqual({ choice: 1, open: 2, openWithReference: 1 });
  });
});

describe('parseImport: an empty or marker-less file', () => {
  it('gives nothing, and nothing to complain about but the lines it ignored', () => {
    expect(parseImport('').questions).toEqual([]);
    const r = parseImport('just some notes\nand more notes\n');
    expect(r.questions).toEqual([]);
    expect(r.total).toBe(0);
    expect(r.issues.map(i => i.kind)).toEqual(['ignored-line', 'ignored-line']);
  });
});

describe('parseImport: topic and explanation lines', () => {
  const file = [
    'Topic: Endocrine system',
    '?Which organ makes insulin?',
    '-Liver',
    '+Pancreas',
    'Explanation: Beta cells of the islets',
    'make insulin.',
    '',
    '?Name the hormone of the thyroid.',
    '-Insulin',
    '+Thyroxine',
    '',
    'Тема: Сердце',
    '?Describe the cardiac cycle.',
    '+Systole, then diastole.',
    'Объяснение: Сначала сокращение, потом расслабление.',
    '',
    'Topic:',
    '?Another one',
    '-a',
    '+b',
  ].join('\n');

  it('gives a question the topic above it and keeps it for the next ones', () => {
    const r = parseImport(file);
    const byText = (text: string) => r.questions.find(q => q.text.startsWith(text))!;
    expect(byText('Which organ')).toMatchObject({ topic: 'Endocrine system' });
    expect(byText('Name the hormone')).toMatchObject({ topic: 'Endocrine system' });
    expect(byText('Describe the cardiac')).toMatchObject({ kind: 'open', topic: 'Сердце' });
  });

  it('an empty "Topic:" ends the topic', () => {
    const r = parseImport(file);
    expect(r.questions.find(q => q.text === 'Another one')).not.toHaveProperty('topic');
  });

  it('attaches an explanation to the question above it, wrapped lines included', () => {
    const r = parseImport(file);
    expect(choice(r.questions[0])).toMatchObject({ options: ['Liver', 'Pancreas'], correctOption: 1, explanation: 'Beta cells of the islets\nmake insulin.' });
    const open = r.questions.find(q => q.kind === 'open' && q.text.startsWith('Describe'))!;
    expect(open).toMatchObject({ explanation: 'Сначала сокращение, потом расслабление.', reference: 'Systole, then diastole.' });
  });

  it('never lets these lines leak into the options, the reference answer or the line numbers', () => {
    const r = parseImport(file);
    expect(r.issues).toEqual([]);
    expect(r.counts).toEqual({ choice: 3, open: 1, openWithReference: 1 });
    expect(choice(r.questions.find(q => q.text === 'Name the hormone of the thyroid.')!).line).toBe(8);
  });

  it('files without these lines read exactly as before: the questions carry no extra keys', () => {
    const r = parseImport('?a\n+1\n-2\n\n?b\n+text\n');
    for (const q of r.questions) {
      expect(q).not.toHaveProperty('topic');
      expect(q).not.toHaveProperty('explanation');
    }
  });

  it('works with the legacy @ # format too', () => {
    const r = parseImport('Mavzu: Yurak\n@Q one\n#&yes\n#no\nIzoh: because\n');
    expect(r.questions).toHaveLength(1);
    expect(r.questions[0]).toMatchObject({ topic: 'Yurak', explanation: 'because', options: ['yes', 'no'], correctOption: 0 });
  });

  it('reports an explanation with no question above it, and one that is too long', () => {
    const lone = parseImport('Explanation: nobody asked\n?a\n+1\n-2\n');
    expect(lone.issues).toEqual([expect.objectContaining({ kind: 'ignored-line', line: 1, skipped: false })]);
    expect(lone.questions[0]).not.toHaveProperty('explanation');

    const long = parseImport(`?a\n+1\n-2\nExplanation: ${'x'.repeat(LIMITS.explanation + 50)}\nTopic: ${'t'.repeat(LIMITS.topic + 5)}\n?b\n+1\n-2\n`);
    expect(long.issues.map(i => i.kind)).toEqual(['meta-trimmed', 'meta-trimmed']);
    expect(long.questions).toHaveLength(2);
    expect(long.questions[0]).toMatchObject({ explanation: 'x'.repeat(LIMITS.explanation) });
    expect(long.questions[1]).toMatchObject({ topic: 't'.repeat(LIMITS.topic) });
  });
});
