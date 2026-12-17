/**
 * Rules of the course library that the browser and the server both apply: which files are accepted, how big,
 * and what their first bytes must look like. No server imports here — the upload form uses it too.
 */

export const MATERIAL_KINDS = ["book", "presentation", "handout", "audio"] as const;
export type MaterialKind = (typeof MATERIAL_KINDS)[number];

export const MATERIAL_LIMITS = { title: 160, author: 120, description: 1000, courses: 20 } as const;

/** Above this a download hurts on a weak connection: the upload form says so. */
export const BIG_FILE_BYTES = 20 * 1024 * 1024;
export const DEFAULT_MAX_FILE_MB = 100;

/** Enough of a file to recognise every accepted format. */
export const HEADER_BYTES = 16;

type Signature = { at: number; bytes: number[] };

const ascii = (text: string, at = 0): Signature => ({ at, bytes: [...text].map((c) => c.charCodeAt(0)) });
const hex = (value: string, at = 0): Signature => ({ at, bytes: value.match(/../g)!.map((b) => parseInt(b, 16)) });

/** docx, pptx, xlsx and epub are zip archives; the old doc, ppt and xls are OLE files. */
const ZIP = [hex("504b0304")];
const OLE = [hex("d0cf11e0a1b11ae1")];

interface FileType {
  mime: string;
  /** Any one of these must match. */
  signatures: Signature[];
  /** A phone's browser can show or play it without another app. */
  viewable?: boolean;
}

/**
 * Deliberately short. Nothing a browser would run (html, svg, js) and no archives.
 */
const FILE_TYPES: Record<string, FileType> = {
  pdf: { mime: "application/pdf", signatures: [ascii("%PDF-")], viewable: true },
  epub: { mime: "application/epub+zip", signatures: ZIP },
  djvu: { mime: "image/vnd.djvu", signatures: [ascii("AT&TFORM")] },
  pptx: { mime: "application/vnd.openxmlformats-officedocument.presentationml.presentation", signatures: ZIP },
  ppt: { mime: "application/vnd.ms-powerpoint", signatures: OLE },
  docx: { mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", signatures: ZIP },
  doc: { mime: "application/msword", signatures: OLE },
  xlsx: { mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", signatures: ZIP },
  xls: { mime: "application/vnd.ms-excel", signatures: OLE },
  mp3: { mime: "audio/mpeg", signatures: [ascii("ID3"), hex("fffb"), hex("fff3"), hex("fff2")], viewable: true },
  m4a: { mime: "audio/mp4", signatures: [ascii("ftyp", 4)], viewable: true },
  jpg: { mime: "image/jpeg", signatures: [hex("ffd8ff")], viewable: true },
  jpeg: { mime: "image/jpeg", signatures: [hex("ffd8ff")], viewable: true },
  png: { mime: "image/png", signatures: [hex("89504e470d0a1a0a")], viewable: true },
};

/** For the `accept` attribute of the file input. */
export const ACCEPT = Object.keys(FILE_TYPES)
  .map((ext) => `.${ext}`)
  .join(",");

export function extensionOf(fileName: string): string {
  const dot = fileName.lastIndexOf(".");
  return dot < 0 ? "" : fileName.slice(dot + 1).toLowerCase();
}

export const fileType = (ext: string): FileType | null => (Object.hasOwn(FILE_TYPES, ext) ? FILE_TYPES[ext]! : null);

export const isViewable = (ext: string) => fileType(ext)?.viewable === true;

export function kindFor(ext: string): MaterialKind {
  if (ext === "ppt" || ext === "pptx") return "presentation";
  if (ext === "mp3" || ext === "m4a") return "audio";
  if (ext === "pdf" || ext === "epub" || ext === "djvu") return "book";
  return "handout";
}

/** Whether the first bytes of an uploaded file are those of the format its name claims. */
export function matchesContent(ext: string, head: Uint8Array): boolean {
  const type = fileType(ext);
  if (!type) return false;
  return type.signatures.some(({ at, bytes }) => bytes.every((b, i) => head[at + i] === b));
}

/** The name a downloaded file gets on the phone: the material's title, without characters file systems refuse. */
export function downloadName(title: string, ext: string): string {
  const base = title
    .replace(/[\u0000-\u001f\u007f<>:"/\\|?*]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^\.+|\.+$/g, "");
  return `${[...base].slice(0, 100).join("").trim() || "material"}.${ext}`;
}

/** RFC 6266 header value. Pure ASCII, so it can be signed and sent as a header; Cyrillic travels in `filename*`. */
export function contentDisposition(type: "inline" | "attachment", fileName: string): string {
  const plain = fileName.replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "_");
  const encoded = encodeURIComponent(fileName).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
  return `${type}; filename="${plain}"; filename*=UTF-8''${encoded}`;
}

export interface SizeUnits {
  b: string;
  kb: string;
  mb: string;
  gb: string;
}

/** "4.2 MB" — students pay for mobile data, so every file shows its weight. */
export function formatBytes(bytes: number, units: SizeUnits, locale: string): string {
  const steps = [units.b, units.kb, units.mb, units.gb];
  let value = Math.max(0, bytes);
  let i = 0;
  while (value >= 1024 && i < steps.length - 1) {
    value /= 1024;
    i++;
  }
  const rounded = i === 0 || value >= 100 ? Math.round(value) : Math.round(value * 10) / 10;
  const text = String(rounded);
  return `${locale === "en" ? text : text.replace(".", ",")} ${steps[i]}`;
}
