/**
 * Checking a typed answer. Strict about the knowledge, forgiving about the keyboard: capitals, punctuation and extra
 * spaces do not matter, and the Tajik letters that need special keys (ӣ ӯ қ ғ ҳ ҷ) match the plain ones next to them,
 * because a phone without a Tajik keyboard must not cost a student a right answer. A wrong word is wrong.
 */

const FOLD: Record<string, string> = { ё: "е", ӣ: "и", ӯ: "у", қ: "к", ғ: "г", ҳ: "х", ҷ: "ч" };

export function normalizeAnswer(text: string): string {
  return text
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[ёӣӯқғҳҷ]/g, (c) => FOLD[c]!)
    // Every apostrophe-like mark (o‘, g’, don`t) becomes one, so Uzbek and English words type the same on any keyboard.
    .replace(/[‘’ʻʼʹ`´]/g, "'")
    .replace(/[^\p{L}\p{N}']+/gu, " ")
    .trim()
    .replace(/\s+/g, " ");
}

/**
 * The answers a card accepts. Several can be written on the back, separated by " / " or on separate lines
 * ("to run / to manage"); a part in brackets is optional ("to run (a business)" also accepts "to run").
 */
export function acceptedAnswers(back: string): string[] {
  const accepted = new Set<string>();
  for (const part of back.split(/\s+\/\s+|\n+/)) {
    const whole = normalizeAnswer(part);
    if (whole) accepted.add(whole);
    const bare = normalizeAnswer(part.replace(/\([^)]*\)|\[[^\]]*\]/g, " "));
    if (bare) accepted.add(bare);
  }
  return [...accepted];
}

export function isCorrectAnswer(typed: string, back: string): boolean {
  const answer = normalizeAnswer(typed);
  return answer !== "" && acceptedAnswers(back).includes(answer);
}
