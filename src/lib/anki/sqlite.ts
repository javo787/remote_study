/**
 * A reader for SQLite database files, just enough for what an Anki package holds: it takes a database that is already
 * in memory, walks the b-trees of its tables and gives the rows back.
 *
 * Why not a SQLite library. Anki 2.1.50+ writes columns with a collation of its own (`unicase`), and stock SQLite
 * refuses to read those tables without it; the wasm builds weigh megabytes and need special packaging in the Docker
 * image. The file format (https://www.sqlite.org/fileformat2.html) is small enough to read directly. As a side effect
 * this code cannot run SQL, cannot write and never touches the disk, which is a good property for a file a stranger
 * uploaded. Every loop and every allocation below is bounded by the size of the input.
 */

export type SqlValue = number | bigint | string | Uint8Array | null;
export type SqlRow = Record<string, SqlValue>;

export class SqliteError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SqliteError";
  }
}

const utf8 = new TextDecoder("utf-8");
/** A b-tree this deep (with 512-byte pages, which are the smallest) would hold more rows than a file can. */
const MAX_DEPTH = 24;
/** The most one row may hold (a cell's payload), a guard against a corrupt size field. */
const MAX_PAYLOAD = 1 << 28;
const HEADER = 100;

/* -------------------------------------------------------------------------- */
/* Numbers                                                                     */
/* -------------------------------------------------------------------------- */

let varintLength = 0;

/** SQLite's variable-length integer (1-9 bytes, big-endian, 7 bits each; the ninth byte holds 8). */
function readVarint(bytes: Uint8Array, at: number): number {
  let value = 0;
  for (let i = 0; i < 8; i++) {
    const byte = bytes[at + i];
    if (byte === undefined) throw new SqliteError("the file ends in the middle of a number");
    value = value * 128 + (byte & 0x7f);
    if (!(byte & 0x80)) {
      varintLength = i + 1;
      return value;
    }
  }
  const last = bytes[at + 8];
  if (last === undefined) throw new SqliteError("the file ends in the middle of a number");
  varintLength = 9;
  // Only a row id or a size can need all 64 bits, and a negative row id is the one case that matters: do it exactly.
  let big = 0n;
  for (let i = 0; i < 8; i++) big = (big << 7n) | BigInt(bytes[at + i]! & 0x7f);
  return Number(BigInt.asIntN(64, (big << 8n) | BigInt(last)));
}

const SAFE_MIN = BigInt(Number.MIN_SAFE_INTEGER);
const SAFE_MAX = BigInt(Number.MAX_SAFE_INTEGER);

/** An integer column: a number while it is exact, a bigint when it would not be. */
function readInt(view: DataView, at: number, width: number): number | bigint {
  switch (width) {
    case 1:
      return view.getInt8(at);
    case 2:
      return view.getInt16(at);
    case 3: {
      const v = (view.getUint8(at) << 16) | view.getUint16(at + 1);
      return v & 0x800000 ? v - 0x1000000 : v;
    }
    case 4:
      return view.getInt32(at);
    case 6:
      return view.getInt16(at) * 2 ** 32 + view.getUint32(at + 2);
    default: {
      const big = view.getBigInt64(at);
      return big >= SAFE_MIN && big <= SAFE_MAX ? Number(big) : big;
    }
  }
}

/** Serial type -> how many bytes of integer it takes (types 1-6). */
const INT_WIDTH = [0, 1, 2, 3, 4, 6, 8] as const;

/* -------------------------------------------------------------------------- */
/* What the table definitions say                                              */
/* -------------------------------------------------------------------------- */

interface Token {
  text: string;
  quoted: boolean;
}

/** Just enough of an SQL tokenizer for `CREATE TABLE`: names, quoted names, punctuation; comments are dropped. */
function tokenize(sql: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  while (i < sql.length) {
    const c = sql[i]!;
    if (/\s/.test(c)) {
      i++;
    } else if (c === "-" && sql[i + 1] === "-") {
      const end = sql.indexOf("\n", i);
      i = end < 0 ? sql.length : end + 1;
    } else if (c === "/" && sql[i + 1] === "*") {
      const end = sql.indexOf("*/", i + 2);
      i = end < 0 ? sql.length : end + 2;
    } else if (c === '"' || c === "'" || c === "`" || c === "[") {
      const close = c === "[" ? "]" : c;
      let text = "";
      let j = i + 1;
      while (j < sql.length) {
        if (sql[j] === close) {
          if (close !== "]" && sql[j + 1] === close) {
            text += close;
            j += 2;
            continue;
          }
          break;
        }
        text += sql[j];
        j++;
      }
      tokens.push({ text, quoted: true });
      i = j + 1;
    } else if (c === "(" || c === ")" || c === ",") {
      tokens.push({ text: c, quoted: false });
      i++;
    } else {
      let j = i + 1;
      while (j < sql.length && !/[\s(),"'`[]/.test(sql[j]!)) j++;
      tokens.push({ text: sql.slice(i, j), quoted: false });
      i = j;
    }
  }
  return tokens;
}

const word = (t: Token | undefined) => (t && !t.quoted ? t.text.toLowerCase() : "");
const CONSTRAINT_WORDS = new Set(["constraint", "primary", "not", "null", "unique", "check", "default", "collate", "references", "generated", "as"]);

interface Table {
  root: number;
  /** In the order the columns were declared. */
  declared: string[];
  /** In the order a row stores its values: for a table without a row id, the primary key comes first. */
  stored: string[];
  /** The column that is the row id itself (`id integer primary key`); a row stores NULL in its place. */
  alias: string | null;
  withoutRowid: boolean;
}

function parseTable(sql: string, root: number): Table | null {
  const tokens = tokenize(sql);
  const open = tokens.findIndex((t) => !t.quoted && t.text === "(");
  if (open < 0) return null;

  // The comma-separated parts of the top-level parentheses.
  const parts: Token[][] = [[]];
  let depth = 0;
  let close = -1;
  for (let i = open; i < tokens.length; i++) {
    const t = tokens[i]!;
    if (!t.quoted && t.text === "(" && ++depth === 1) continue;
    if (!t.quoted && t.text === ")" && --depth === 0) {
      close = i;
      break;
    }
    if (!t.quoted && t.text === "," && depth === 1) parts.push([]);
    else parts[parts.length - 1]!.push(t);
  }
  if (close < 0) return null;
  const withoutRowid = tokens.slice(close + 1).map(word).join(" ").includes("without rowid");

  const declared: string[] = [];
  const types = new Map<string, string>();
  const inlineKey: string[] = [];
  let tableKey: string[] | null = null;
  for (const part of parts) {
    const first = part[0];
    if (!first) continue;
    const w = word(first);
    if (w === "primary" && word(part[1]) === "key") {
      tableKey = part.slice(2).filter((t) => t.quoted || /^[\w$]/.test(t.text)).map((t) => t.text.toLowerCase()).filter((n) => !["asc", "desc", "autoincrement", "collate", "unicase", "nocase", "binary", "rtrim"].includes(n));
      continue;
    }
    if (w === "constraint" || w === "unique" || w === "check" || w === "foreign") continue;
    const name = first.text.toLowerCase();
    declared.push(name);
    const rest = part.slice(1);
    const end = rest.findIndex((t) => CONSTRAINT_WORDS.has(word(t)));
    types.set(name, rest.slice(0, end < 0 ? rest.length : end).map(word).join(" "));
    for (let i = 0; i + 1 < rest.length; i++) {
      if (word(rest[i]) === "primary" && word(rest[i + 1]) === "key") inlineKey.push(name);
    }
  }
  if (!declared.length) return null;

  const key = tableKey ?? inlineKey;
  const stored = withoutRowid ? [...key, ...declared.filter((c) => !key.includes(c))] : declared;
  const alias = !withoutRowid && key.length === 1 && types.get(key[0]!) === "integer" ? key[0]! : null;
  return { root, declared, stored, alias, withoutRowid };
}

/* -------------------------------------------------------------------------- */
/* The file                                                                    */
/* -------------------------------------------------------------------------- */

interface Cell {
  rowid: number;
  payload: Uint8Array;
}

const MASTER: Table = {
  root: 1,
  declared: ["type", "name", "tbl_name", "rootpage", "sql"],
  stored: ["type", "name", "tbl_name", "rootpage", "sql"],
  alias: null,
  withoutRowid: false,
};

export class SqliteFile {
  private readonly view: DataView;
  private readonly pageSize: number;
  /** The part of a page that is not reserved for the extensions SQLite may keep at its end. */
  private readonly usable: number;
  private readonly pageCount: number;
  private readonly tables = new Map<string, Table>();

  constructor(private readonly bytes: Uint8Array) {
    const magic = "SQLite format 3\0";
    if (bytes.length < 512 || [...magic].some((c, i) => bytes[i] !== c.charCodeAt(0))) throw new SqliteError("not a SQLite database");
    this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const declared = this.view.getUint16(16);
    this.pageSize = declared === 1 ? 65536 : declared;
    if (this.pageSize < 512 || this.pageSize > 65536 || (this.pageSize & (this.pageSize - 1)) !== 0) throw new SqliteError("bad page size");
    this.usable = this.pageSize - bytes[20]!;
    if (this.usable < 480) throw new SqliteError("bad page size");
    // 0 is a database that has no tables yet; 1 is UTF-8, the only encoding Anki writes.
    if (this.view.getUint32(56) > 1) throw new SqliteError("not UTF-8 text");
    // What the file really holds, not what its header says: a file may have been cut short or padded.
    this.pageCount = Math.floor(bytes.length / this.pageSize);
    this.readSchema();
  }

  /** Whether the database has a table of that name (SQLite does not care about case). */
  has(table: string): boolean {
    return this.tables.has(table.toLowerCase());
  }

  /** The columns as they were declared. */
  columns(table: string): string[] {
    return [...this.table(table).declared];
  }

  /** The rows of a table, in the order SQLite stores them (by row id; by primary key for a table without one). */
  *rows(table: string): Generator<SqlRow> {
    yield* this.read(this.table(table));
  }

  private table(name: string): Table {
    const table = this.tables.get(name.toLowerCase());
    if (!table) throw new SqliteError(`no table ${name}`);
    return table;
  }

  private readSchema() {
    for (const row of this.read(MASTER)) {
      if (row.type !== "table" || typeof row.name !== "string" || typeof row.sql !== "string") continue;
      const root = Number(row.rootpage);
      if (!(root >= 1)) continue; // virtual tables have none
      const table = parseTable(row.sql, root);
      if (table) this.tables.set(row.name.toLowerCase(), table);
    }
  }

  private *read(table: Table): Generator<SqlRow> {
    try {
      for (const cell of this.walk(table.root, table.withoutRowid ? "index" : "table", 0, { pages: this.pageCount })) {
        const values = this.record(cell.payload);
        const row: SqlRow = {};
        table.stored.forEach((name, i) => {
          row[name] = values[i] ?? null;
        });
        if (table.alias) row[table.alias] = cell.rowid;
        yield row;
      }
    } catch (error) {
      // A pointer past the end of the file: the file is damaged, not the program.
      if (error instanceof RangeError) throw new SqliteError("the file is damaged");
      throw error;
    }
  }

  /** The cells of one b-tree in key order. Table b-trees keep their rows in the leaves, index b-trees in every page. */
  private *walk(page: number, kind: "table" | "index", depth: number, budget: { pages: number }): Generator<Cell> {
    // In a sound tree every page is reached once and the depth is small; anything else is a loop made by a bad file.
    if (depth > MAX_DEPTH || --budget.pages < 0) throw new SqliteError("the file is damaged");
    if (!Number.isInteger(page) || page < 1 || page > this.pageCount) throw new SqliteError("the file is damaged");
    const base = (page - 1) * this.pageSize;
    const head = base + (page === 1 ? HEADER : 0);
    const type = this.bytes[head]!;
    const leaf = type === 0x0d || type === 0x0a;
    const interior = type === 0x05 || type === 0x02;
    if (!(leaf || interior) || (type === 0x0d || type === 0x05) !== (kind === "table")) throw new SqliteError("the file is damaged");

    const count = this.view.getUint16(head + 3);
    const pointers = head + (leaf ? 8 : 12);
    const end = base + this.usable;
    if (pointers + count * 2 > end) throw new SqliteError("the file is damaged");

    for (let i = 0; i < count; i++) {
      const at = base + this.view.getUint16(pointers + i * 2);
      if (at < pointers || at >= end) throw new SqliteError("the file is damaged");
      if (leaf) {
        yield kind === "table" ? this.tableCell(at) : this.indexCell(at);
      } else {
        yield* this.walk(this.view.getUint32(at), kind, depth + 1, budget);
        if (kind === "index") yield this.indexCell(at + 4);
      }
    }
    if (interior) yield* this.walk(this.view.getUint32(head + 8), kind, depth + 1, budget);
  }

  private tableCell(at: number): Cell {
    const size = readVarint(this.bytes, at);
    const afterSize = at + varintLength;
    const rowid = readVarint(this.bytes, afterSize);
    return { rowid, payload: this.payload(afterSize + varintLength, size, true) };
  }

  private indexCell(at: number): Cell {
    const size = readVarint(this.bytes, at);
    return { rowid: 0, payload: this.payload(at + varintLength, size, false) };
  }

  /** A cell's content: what fits in the page, then the rest from the chain of overflow pages. */
  private payload(at: number, size: number, tableLeaf: boolean): Uint8Array {
    if (!(size >= 0) || size > MAX_PAYLOAD || size > this.bytes.length) throw new SqliteError("the file is damaged");
    const u = this.usable;
    const max = tableLeaf ? u - 35 : Math.floor(((u - 12) * 64) / 255) - 23;
    if (size <= max) {
      if (at + size > this.bytes.length) throw new SqliteError("the file is damaged");
      return this.bytes.subarray(at, at + size);
    }
    const min = Math.floor(((u - 12) * 32) / 255) - 23;
    const fit = min + ((size - min) % (u - 4));
    const local = fit <= max ? fit : min;
    if (at + local + 4 > this.bytes.length) throw new SqliteError("the file is damaged");
    const out = new Uint8Array(size);
    out.set(this.bytes.subarray(at, at + local));
    let filled = local;
    let next = this.view.getUint32(at + local);
    for (let hops = 0; filled < size; hops++) {
      if (next < 1 || next > this.pageCount || hops > this.pageCount) throw new SqliteError("the file is damaged");
      const page = (next - 1) * this.pageSize;
      const take = Math.min(u - 4, size - filled);
      out.set(this.bytes.subarray(page + 4, page + 4 + take), filled);
      filled += take;
      next = this.view.getUint32(page);
    }
    return out;
  }

  /** A row as it is stored: a header of column types, then the values. */
  private record(data: Uint8Array): SqlValue[] {
    const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
    const headerSize = readVarint(data, 0);
    let p = varintLength;
    if (headerSize > data.length || headerSize < p) throw new SqliteError("the file is damaged");
    const kinds: number[] = [];
    while (p < headerSize) {
      kinds.push(readVarint(data, p));
      p += varintLength;
    }
    const values: SqlValue[] = [];
    let q = headerSize;
    for (const kind of kinds) {
      if (kind === 0) {
        values.push(null);
      } else if (kind <= 6) {
        const width = INT_WIDTH[kind]!;
        if (q + width > data.length) throw new SqliteError("the file is damaged");
        values.push(readInt(view, q, width));
        q += width;
      } else if (kind === 7) {
        if (q + 8 > data.length) throw new SqliteError("the file is damaged");
        values.push(view.getFloat64(q));
        q += 8;
      } else if (kind === 8 || kind === 9) {
        values.push(kind - 8);
      } else if (kind >= 12) {
        const length = (kind - 12 - (kind % 2 ? 1 : 0)) / 2;
        if (q + length > data.length) throw new SqliteError("the file is damaged");
        values.push(kind % 2 ? utf8.decode(data.subarray(q, q + length)) : data.slice(q, q + length));
        q += length;
      } else {
        throw new SqliteError("the file is damaged");
      }
    }
    return values;
  }
}
