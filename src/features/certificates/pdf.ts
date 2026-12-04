import "server-only";
import fontkit from "@pdf-lib/fontkit";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { PDFDocument, rgb, type PDFFont } from "pdf-lib";
import { formatDate } from "@/lib/date";
import { fmt, getDictionary } from "@/lib/i18n";
import type { CertificateDto } from "@/server/dal/certificates.dal";
import type { Locale } from "@/types";

/** Inter ships as one file per script; a string is drawn with the first file that covers all of it. */
const SUBSETS = ["latin", "latin-ext", "cyrillic", "cyrillic-ext"] as const;
type Weight = 400 | 600 | 700;

const fontDir = path.join(process.cwd(), "node_modules", "@fontsource", "inter", "files");
const fileBytes = new Map<string, Promise<Buffer>>();
const load = (subset: string, weight: Weight) => {
  const name = `inter-${subset}-${weight}-normal.woff`;
  let p = fileBytes.get(name);
  if (!p) fileBytes.set(name, (p = readFile(path.join(fontDir, name))));
  return p;
};

class Fonts {
  private cache = new Map<string, PDFFont>();
  constructor(private doc: PDFDocument) {}

  private async get(subset: (typeof SUBSETS)[number], weight: Weight) {
    const key = `${subset}-${weight}`;
    let f = this.cache.get(key);
    if (!f) {
      f = await this.doc.embedFont(await load(subset, weight), { subset: true });
      this.cache.set(key, f);
    }
    return f;
  }

  /** Font that covers `text`; characters no subset has are replaced with "?" rather than crashing. */
  async pick(text: string, weight: Weight): Promise<{ font: PDFFont; text: string }> {
    const wanted = [...text].filter((c) => c.trim());
    let best: { font: PDFFont; missing: number } | null = null;
    for (const subset of SUBSETS) {
      const font = await this.get(subset, weight);
      const have = new Set(font.getCharacterSet());
      const missing = wanted.filter((c) => !have.has(c.codePointAt(0)!)).length;
      if (missing === 0) return { font, text };
      if (!best || missing < best.missing) best = { font, missing };
    }
    const have = new Set(best!.font.getCharacterSet());
    return { font: best!.font, text: [...text].map((c) => (!c.trim() || have.has(c.codePointAt(0)!) ? c : "?")).join("") };
  }
}

const INK = rgb(0.067, 0.094, 0.153);
const MUTED = rgb(0.42, 0.45, 0.5);
const BRAND = rgb(1, 0.416, 0.239);

export async function buildCertificatePdf(cert: CertificateDto, locale: Locale): Promise<Uint8Array> {
  // The PDF is drawn left-to-right without text shaping, so Arabic falls back to English labels.
  const labelLocale: Locale = locale === "ar" ? "en" : locale;
  const t = getDictionary(labelLocale);
  const c = t.certificates;

  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  doc.setTitle(`${c.heading} — ${cert.course.title}`);
  doc.setAuthor("Learnio");
  doc.setSubject(cert.code);
  const fonts = new Fonts(doc);

  const W = 841.89;
  const H = 595.28;
  const page = doc.addPage([W, H]);
  page.drawRectangle({ x: 0, y: 0, width: W, height: H, color: rgb(1, 0.98, 0.95) });
  page.drawRectangle({ x: 22, y: 22, width: W - 44, height: H - 44, borderColor: BRAND, borderWidth: 2.5 });
  page.drawRectangle({ x: 30, y: 30, width: W - 60, height: H - 60, borderColor: rgb(1, 0.78, 0.66), borderWidth: 0.8 });

  const text = async (raw: string, opts: { y: number; size: number; weight?: Weight; color?: ReturnType<typeof rgb>; maxWidth?: number; x?: number; align?: "center" | "left"; lineGap?: number }) => {
    const { font, text: safe } = await fonts.pick(raw, opts.weight ?? 400);
    let size = opts.size;
    const max = opts.maxWidth ?? W - 160;
    // Shrink long single lines (names) before resorting to wrapping.
    while (size > 14 && font.widthOfTextAtSize(safe, size) > max && opts.align !== "left") size -= 1;
    const words = safe.split(/\s+/);
    const lines: string[] = [];
    let line = "";
    for (const w of words) {
      const next = line ? `${line} ${w}` : w;
      if (font.widthOfTextAtSize(next, size) > max && line) {
        lines.push(line);
        line = w;
      } else line = next;
    }
    if (line) lines.push(line);
    const gap = opts.lineGap ?? size * 1.25;
    lines.forEach((l, i) => {
      const width = font.widthOfTextAtSize(l, size);
      page.drawText(l, { x: opts.align === "left" ? (opts.x ?? 0) : (W - width) / 2, y: opts.y - i * gap, size, font, color: opts.color ?? INK });
    });
    return opts.y - (lines.length - 1) * gap;
  };

  // Brand + heading
  await text("Learnio", { y: H - 88, size: 26, weight: 700 });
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
  await text(fmt(c.issuedOn, { date: formatDate(cert.issuedAt, labelLocale) }), { x: colX[0], y: baseY + 6, size: 10.5, align: "left", maxWidth: 170 });
  await text(cert.instructor.name, { x: colX[1], y: baseY + 30, size: 12, weight: 600, align: "left", maxWidth: 150 });
  await text(c.signature, { x: colX[1], y: baseY + 6, size: 10.5, color: MUTED, align: "left", maxWidth: 150 });
  await text(`${c.code}: ${cert.code}`, { x: colX[2], y: baseY + 6, size: 10.5, align: "left", maxWidth: 190 });
  await text(c.awardedBy, { y: 54, size: 10, color: MUTED });

  return doc.save();
}
