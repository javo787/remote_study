import * as zlib from "node:zlib";
import { AnkiError } from "./errors";
import { pbNumber, pbText } from "./protobuf";
import { SqliteError, SqliteFile, type SqlValue } from "./sqlite";
import { openZip, type RangeSource } from "./zip";

/**
 * An Anki package (`.apkg`, or `.colpkg` of the whole collection) is a zip with a SQLite database in it. Anki wrote
 * the database three ways over the years, and all three are read here:
 *   - `collection.anki21b`: Anki 2.1.50+ (the default now): zstd-compressed, note types and decks in their own tables;
 *   - `collection.anki21`:  "support older Anki versions" exports: note types and decks as JSON inside the `col` table;
 *   - `collection.anki2`:   Anki 2.0 and 2.1 before that: the same layout as the previous one.
 * A package of the newest kind also holds a `collection.anki2` that is a decoy ("update Anki to read this"), so the
 * newest name wins.
 */
export interface AnkiNotetype {
  id: string;
  name: string;
  cloze: boolean;
  fields: string[];
  templates: { name: string; front: string; back: string }[];
  /** The CSS its cards are styled with; part of what decides which words a card shows (see `css.ts`). */
  css: string;
}

export interface AnkiDeck {
  id: string;
  /** Sub-decks are written `Parent::Child`. */
  name: string;
}

export interface AnkiCard {
  nid: string;
  /** The deck the card belongs to (for a card that is in a filtered deck for now, the one it comes from). */
  deck: string;
  /** The template it is made by; for a cloze note type, the number of the cloze minus one. */
  ord: number;
}

export interface AnkiNote {
  id: string;
  type: string;
  fields: string[];
  tags: string;
}

export interface AnkiCollection {
  decks: ReadonlyMap<string, AnkiDeck>;
  notetypes: ReadonlyMap<string, AnkiNotetype>;
  cards: readonly AnkiCard[];
  /** The notes with these ids, each once. */
  notes(wanted: ReadonlySet<string>): Generator<AnkiNote>;
}

/** The biggest database this server unpacks. Real ones, even of 100 000 cards, are a fraction of it. */
export const MAX_COLLECTION_BYTES = 64 * 1024 * 1024;

const utf8 = new TextDecoder();
const id = (value: SqlValue | undefined) => String(value ?? "");
const text = (value: SqlValue | undefined) => (typeof value === "string" ? value : value instanceof Uint8Array ? utf8.decode(value) : "");
const blob = (value: SqlValue | undefined) => (value instanceof Uint8Array ? value : new TextEncoder().encode(text(value)));
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);

function json(source: string): Record<string, unknown> {
  try {
    const parsed: unknown = JSON.parse(source);
    return isRecord(parsed) ? parsed : {};
  } catch {
    throw new AnkiError("damaged", "collection settings");
  }
}

/** Anki 2.1.50+: note types, fields, templates and decks are tables, with a protobuf message for the details. */
function readTables(db: SqliteFile): { notetypes: Map<string, AnkiNotetype>; decks: Map<string, AnkiDeck> } {
  const notetypes = new Map<string, AnkiNotetype>();
  for (const row of db.rows("notetypes")) {
    const config = blob(row.config);
    notetypes.set(id(row.id), { id: id(row.id), name: text(row.name), cloze: pbNumber(config, 1) === 1, fields: [], templates: [], css: pbText(config, 3) });
  }
  const fields = [...db.rows("fields")].sort((a, b) => Number(a.ord) - Number(b.ord));
  for (const row of fields) notetypes.get(id(row.ntid))?.fields.push(text(row.name));
  const templates = [...db.rows("templates")].sort((a, b) => Number(a.ord) - Number(b.ord));
  for (const row of templates) {
    const config = blob(row.config);
    notetypes.get(id(row.ntid))?.templates.push({ name: text(row.name), front: pbText(config, 1), back: pbText(config, 2) });
  }
  const decks = new Map<string, AnkiDeck>();
  for (const row of db.rows("decks")) decks.set(id(row.id), { id: id(row.id), name: text(row.name).replace(/\x1f/g, "::") });
  return { notetypes, decks };
}

/** Older databases keep the same things as JSON in the only row of `col`. */
function readJson(db: SqliteFile): { notetypes: Map<string, AnkiNotetype>; decks: Map<string, AnkiDeck> } {
  const col = db.rows("col").next().value;
  if (!col) throw new AnkiError("damaged", "no collection row");
  const byOrd = (a: unknown, b: unknown) => Number(isRecord(a) ? a.ord : 0) - Number(isRecord(b) ? b.ord : 0);

  const notetypes = new Map<string, AnkiNotetype>();
  for (const [key, model] of Object.entries(json(text(col.models)))) {
    if (!isRecord(model)) continue;
    const list = (value: unknown) => (Array.isArray(value) ? [...value].sort(byOrd).filter(isRecord) : []);
    notetypes.set(key, {
      id: key,
      name: String(model.name ?? ""),
      cloze: model.type === 1,
      fields: list(model.flds).map((f) => String(f.name ?? "")),
      templates: list(model.tmpls).map((t) => ({ name: String(t.name ?? ""), front: String(t.qfmt ?? ""), back: String(t.afmt ?? "") })),
      css: String(model.css ?? ""),
    });
  }
  const decks = new Map<string, AnkiDeck>();
  for (const [key, deck] of Object.entries(json(text(col.decks)))) {
    if (isRecord(deck)) decks.set(key, { id: key, name: String(deck.name ?? "") });
  }
  return { notetypes, decks };
}

export function loadCollection(db: SqliteFile): AnkiCollection {
  try {
    if (!db.has("notes") || !db.has("cards")) throw new AnkiError("notPackage", "no notes or cards");
    const { notetypes, decks } = db.has("notetypes") ? readTables(db) : readJson(db);
    const cards: AnkiCard[] = [];
    for (const row of db.rows("cards")) {
      // A card studied in a filtered deck is filed there for now; where it belongs is in `odid`.
      const home = Number(row.odid) ? row.odid : row.did;
      cards.push({ nid: id(row.nid), deck: id(home), ord: Number(row.ord) });
    }
    return {
      notetypes,
      decks,
      cards,
      *notes(wanted) {
        for (const row of db.rows("notes")) {
          const noteId = id(row.id);
          if (!wanted.has(noteId)) continue;
          yield { id: noteId, type: id(row.mid), fields: text(row.flds).split("\x1f"), tags: text(row.tags).trim() };
        }
      },
    };
  } catch (error) {
    if (error instanceof SqliteError) throw new AnkiError("damaged", error.message);
    throw error;
  }
}

function unzstd(data: Uint8Array): Uint8Array {
  // Node 22.15+ has it built in. On an older Node the file is turned away with a hint to export it the other way.
  if (typeof zlib.zstdDecompressSync !== "function") throw new AnkiError("unsupported", "zstd");
  try {
    return zlib.zstdDecompressSync(data, { maxOutputLength: MAX_COLLECTION_BYTES });
  } catch (error) {
    throw new AnkiError((error as { code?: string }).code === "ERR_BUFFER_TOO_LARGE" ? "tooBig" : "damaged", "zstd");
  }
}

/** Opens the package behind `source` (read in ranges) and reads the collection in it. */
export async function openPackage(source: RangeSource): Promise<AnkiCollection> {
  const zip = await openZip(source, (name) => name.startsWith("collection."));
  const name = (["collection.anki21b", "collection.anki21", "collection.anki2"] as const).find((n) => zip.has(n));
  if (!name) throw new AnkiError("notPackage", "no collection");
  const packed = await zip.read(name, MAX_COLLECTION_BYTES);
  const bytes = name === "collection.anki21b" ? unzstd(packed) : packed;
  try {
    return loadCollection(new SqliteFile(bytes));
  } catch (error) {
    if (error instanceof SqliteError) throw new AnkiError(error.message.includes("not a SQLite") ? "notPackage" : "damaged", error.message);
    throw error;
  }
}
