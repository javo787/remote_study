import "server-only";
import fontkit from "@pdf-lib/fontkit";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { PDFDocument, rgb, type Color, type PDFFont, type PDFPage } from "pdf-lib";
import { formatDate } from "@/lib/date";
import { fmt, getDictionary } from "@/lib/i18n";
import type { CertificateDto } from "@/server/dal/certificates.dal";
import type { Locale } from "@/types";

/**
 * Inter ships as one file per script (latin, latin-ext, cyrillic, cyrillic-ext). Tajik mixes three of them in a
 * single sentence (Cyrillic letters, ҳ/қ/ӣ from cyrillic-ext, digits from latin), so every character is drawn
 * with the first file that has it and a string becomes a few consecutive runs.
 */
const SUBSETS = ["latin", "latin-ext", "cyrillic", "cyrillic-ext"] as const;
type Subset = (typeof SUBSETS)[number];
type Weight = 400 | 600 | 700;

const fontDir = path.join(process.cwd(), "node_modules", "@fontsource", "inter", "files");
const fileBytes = new Map<string, Promise<Buffer>>();
const load = (subset: Subset, weight: Weight) => {
  const name = `inter-${subset}-${weight}-normal.woff`;
  let p = fileBytes.get(name);
  if (!p) fileBytes.set(name, (p = readFile(path.join(fontDir, name))));
  return p;
};

/** Code points each file really contains (parsed once per process, not per document). */
const charsets = new Map<string, Promise<Set<number>>>();
const charset = (subset: Subset, weight: Weight) => {
  const key = `${subset}-${weight}`;
  let p = charsets.get(key);
  if (!p) charsets.set(key, (p = load(subset, weight).then((bytes) => new Set<number>(fontkit.create(bytes).characterSet))));
  return p;
};

interface Face {
  width(text: string, size: number): number;
  draw(page: PDFPage, text: string, x: number, y: number, size: number, color: Color): void;
}

class Fonts {
  private embedded = new Map<string, Promise<PDFFont>>();
  constructor(private doc: PDFDocument) {}

  private embed(subset: Subset, weight: Weight) {
    const key = `${subset}-${weight}`;
    let f = this.embedded.get(key);
    if (!f) this.embedded.set(key, (f = load(subset, weight).then((bytes) => this.doc.embedFont(bytes, { subset: true }))));
    return f;
  }

  /**
   * A face for `text` at one weight. Only the files its characters need are embedded; the returned helpers
   * work on any substring of `text` (the caller wraps lines), and characters no file has are drawn as "?".
   */
  async forText(text: string, weight: Weight): Promise<Face> {
    const sets = await Promise.all(SUBSETS.map(async (subset) => ({ subset, have: await charset(subset, weight) })));
    const has = (subset: Subset, cp: number) => sets.find((x) => x.subset === subset)!.have.has(cp);
    const home = (cp: number) => sets.find((x) => x.have.has(cp))?.subset;

    const needed = new Set<Subset>();
    for (const ch of text) needed.add(home(ch.codePointAt(0)!) ?? "latin");
    const fonts = new Map<Subset, PDFFont>();
    for (const subset of needed) fonts.set(subset, await this.embed(subset, weight));

    // Stay in the current file while it covers the next character, so spaces don't split every word into its own run.
    const runs = (str: string) => {
      const out: Array<{ subset: Subset; text: string }> = [];
      let cur: Subset | null = null;
      for (const ch of str) {
        const cp = ch.codePointAt(0)!;
        let subset: Subset | undefined = cur && has(cur, cp) ? cur : home(cp);
        let c = ch;
        if (!subset) [subset, c] = ["latin", "?"];
        const last = out[out.length - 1];
        if (last && last.subset === subset) last.text += c;
        else out.push({ subset, text: c });
        cur = subset;
      }
      return out.map((r) => ({ font: fonts.get(r.subset)!, text: r.text }));
    };

    return {
      width: (str, size) => runs(str).reduce((n, r) => n + r.font.widthOfTextAtSize(r.text, size), 0),
      draw(page, str, x, y, size, color) {
        let cx = x;
        for (const r of runs(str)) {
          page.drawText(r.text, { x: cx, y, size, font: r.font, color });
          cx += r.font.widthOfTextAtSize(r.text, size);
        }
      },
    };
  }
}

const INK = rgb(0.067, 0.094, 0.153);
const MUTED = rgb(0.42, 0.45, 0.5);
const BRAND = rgb(1, 0.416, 0.239);

export async function buildCertificatePdf(cert: CertificateDto, locale: Locale): Promise<Uint8Array> {
  const t = getDictionary(locale);
  const c = t.certificates;

  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  doc.setTitle(`${c.heading} — ${cert.course.title}`);
  doc.setAuthor("Anvil Academy");
  doc.setSubject(cert.code);
  const fonts = new Fonts(doc);

  const W = 841.89;
  const H = 595.28;
  const page = doc.addPage([W, H]);
  page.drawRectangle({ x: 0, y: 0, width: W, height: H, color: rgb(1, 0.98, 0.95) });
  page.drawRectangle({ x: 22, y: 22, width: W - 44, height: H - 44, borderColor: BRAND, borderWidth: 2.5 });
  page.drawRectangle({ x: 30, y: 30, width: W - 60, height: H - 60, borderColor: rgb(1, 0.78, 0.66), borderWidth: 0.8 });

  const text = async (raw: string, opts: { y: number; size: number; weight?: Weight; color?: ReturnType<typeof rgb>; maxWidth?: number; x?: number; align?: "center" | "left"; lineGap?: number }) => {
    const face = await fonts.forText(raw, opts.weight ?? 400);
    let size = opts.size;
    const max = opts.maxWidth ?? W - 160;
    // Shrink long single lines (names) before resorting to wrapping.
    while (size > 14 && face.width(raw, size) > max && opts.align !== "left") size -= 1;
    const words = raw.split(/\s+/);
    const lines: string[] = [];
    let line = "";
    for (const w of words) {
      const next = line ? `${line} ${w}` : w;
      if (face.width(next, size) > max && line) {
        lines.push(line);
        line = w;
      } else line = next;
    }
    if (line) lines.push(line);
    const gap = opts.lineGap ?? size * 1.25;
    lines.forEach((l, i) => {
      const width = face.width(l, size);
      face.draw(page, l, opts.align === "left" ? (opts.x ?? 0) : (W - width) / 2, opts.y - i * gap, size, opts.color ?? INK);
    });
    return opts.y - (lines.length - 1) * gap;
  };

  // Brand + heading
  await text("Anvil Academy", { y: H - 88, size: 26, weight: 700 });
  await text(c.heading.toUpperCase(), { y: H - 140, size: 13, weight: 600, color: BRAND });
  page.drawLine({ start: { x: W / 2 - 40, y: H - 154 }, end: { x: W / 2 + 40, y: H - 154 }, thickness: 1.5, color: BRAND });

  await text(c.certifies, { y: H - 192, size: 13, color: MUTED });
  await text(cert.student.name, { y: H - 240, size: 40, weight: 700, maxWidth: W - 180 });
  await text(c.completed, { y: H - 280, size: 13, color: MUTED });
  const afterTitle = await text(cert.course.title, { y: H - 322, size: 24, weight: 600, maxWidth: W - 220, lineGap: 30 });
  await text(fmt(t.common.hours, { n: cert.course.hours }), { y: afterTitle - 30, size: 12, color: MUTED });

  // Footer: date · signature · code
  const baseY = 96;
  const colX = [90, W / 2 - 70, W - 250];
  page.drawLine({ start: { x: colX[0]!, y: baseY + 24 }, end: { x: colX[0]! + 160, y: baseY + 24 }, thickness: 0.8, color: MUTED });
  page.drawLine({ start: { x: colX[1]!, y: baseY + 24 }, end: { x: colX[1]! + 140, y: baseY + 24 }, thickness: 0.8, color: MUTED });
  page.drawLine({ start: { x: colX[2]!, y: baseY + 24 }, end: { x: colX[2]! + 160, y: baseY + 24 }, thickness: 0.8, color: MUTED });
  await text(fmt(c.issuedOn, { date: formatDate(cert.issuedAt, locale) }), { x: colX[0], y: baseY + 6, size: 10.5, align: "left", maxWidth: 170 });
  await text(cert.instructor.name, { x: colX[1], y: baseY + 30, size: 12, weight: 600, align: "left", maxWidth: 150 });
  await text(c.signature, { x: colX[1], y: baseY + 6, size: 10.5, color: MUTED, align: "left", maxWidth: 150 });
  await text(`${c.code}: ${cert.code}`, { x: colX[2], y: baseY + 6, size: 10.5, align: "left", maxWidth: 190 });
  await text(c.awardedBy, { y: 54, size: 10, color: MUTED });

  return doc.save();
}
