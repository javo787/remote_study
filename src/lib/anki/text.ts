/**
 * Anki keeps card text as HTML; the cards here are plain text. This turns one into the other the way a reader would see
 * it: line breaks stay, lists become bullets, formatting disappears, entities are decoded, and pictures and sounds are
 * counted (they are not carried over) so the teacher can be told what was left out.
 *
 * No Node imports: the browser reads Anki's text exports with this too.
 */
export interface PlainText {
  text: string;
  images: number;
  sounds: number;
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
const BLOCK = new Set(["div", "p", "ul", "ol", "table", "tr", "blockquote", "pre", "h1", "h2", "h3", "h4", "h5", "h6", "section", "article", "header", "footer", "dl", "dt", "dd", "center", "hr", "li"]);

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

export function htmlToText(html: string): PlainText {
  let images = 0;
  let sounds = 0;
  // A file name is not long; the limit keeps a stray "[sound:" from searching to the end of the text each time.
  const source = withoutComments(html).replace(/\[sound:[^\]\n]{0,300}\]/gi, () => {
    sounds++;
    return "";
  });

  let out = "";
  let lineStart = true;
  let mode: "sup" | "sub" | null = null;
  const lineBreak = () => {
    out += "\n";
    lineStart = true;
  };
  const text = (raw: string) => {
    let s = decodeEntities(raw.replace(/\s+/g, " "));
    if (lineStart) s = s.replace(/^ +/, "");
    if (!s) return;
    if (mode) s = script(s, mode === "sup" ? SUPERSCRIPT : SUBSCRIPT);
    out += s;
    lineStart = false;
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
    text(source.slice(last, match.index));
    last = match.index + match[0].length;
    if (!closing && (name === "script" || name === "style" || name === "audio" || name === "video")) {
      if (name === "audio" || name === "video") sounds++;
      if (!match[0].endsWith("/>")) skipping = name;
    } else if (name === "br") {
      lineBreak();
    } else if (name === "img") {
      images++;
    } else if (name === "sup" || name === "sub") {
      mode = closing ? null : name;
    } else if (name === "td" || name === "th") {
      if (closing) text(" | ");
    } else if (BLOCK.has(name)) {
      if (!lineStart) lineBreak();
      if (name === "li" && !closing) {
        out += "• ";
        lineStart = false;
      }
    }
  }
  if (!skipping) text(source.slice(last));

  const plain = out
    .replace(/[\u200b\ufeff]/g, "")
    .replace(/\u00a0/g, " ")
    // Runs of spaces first: the patterns below would be slow on a very long run.
    .replace(/ {2,}/g, " ")
    .replace(/ \| ?(?=\n|$)/g, "")
    .replace(/ \n/g, "\n")
    .replace(/\n /g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return { text: plain, images, sounds };
}
