import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import expected from "./__fixtures__/sqlite/expected.json";
import { digestOf } from "./digest-fixture";
import { SqliteError, SqliteFile } from "./sqlite";

/**
 * The databases here were made by SQLite itself (Python's `sqlite3`): different page sizes, rows that spill into
 * overflow pages, tables with a row id and without one, a tree three levels deep. `expected.json` holds a digest of
 * every table as SQLite reads it; the reader must arrive at the same digest.
 */

const open = (name: string) => new Uint8Array(gunzipSync(readFileSync(new URL(`./__fixtures__/sqlite/${name}.db.gz`, import.meta.url))));

describe("SqliteFile", () => {
  for (const [name, tables] of Object.entries(expected.synthetic)) {
    describe(`${name} (${name.replace(/\D/g, "")}-byte pages)`, () => {
      const db = new SqliteFile(open(name.replace(".db", "")));

      for (const [table, want] of Object.entries(tables)) {
        it(`reads the table ${table}: ${want.count} rows, every value as SQLite has it`, () => {
          expect(digestOf(db, table)).toEqual(want);
        });
      }
    });
  }

  it("brings the rows of a table with a row id in the order of that id", () => {
    const db = new SqliteFile(open("s512"));
    const ids = [...db.rows("t")].map((row) => row.id as number);
    expect(ids.length).toBeGreaterThan(100);
    expect(ids).toEqual([...ids].sort((a, b) => a - b));
    // `id integer primary key` is the row id itself: the row stores NULL there.
    expect(ids.every((id) => Number.isInteger(id))).toBe(true);
  });

  it("goes down a tree of three levels and reads values of every width", () => {
    const db = new SqliteFile(open("s512"));
    const rows = [...db.rows("big")];
    expect(rows).toHaveLength(12000);
    expect(rows[0]).toEqual({ id: 1, x: -5000 });
    expect(rows[11999]).toEqual({ id: 12000, x: 11999 * 7 - 5000 });
    const wide = [...new SqliteFile(open("s4096")).rows("t")].map((row) => row.i);
    expect(wide).toContain(2 ** 53 - 1);
    expect(wide).toContain(2n ** 63n - 1n);
    expect(wide).toContain(-(2n ** 63n));
    expect(wide).toContain(null);
  });

  it("knows the columns as they were declared, quoted names, comments and constraints included", () => {
    const db = new SqliteFile(open("s512"));
    expect(db.columns("odd name")).toEqual(["weird col", "t"]);
    expect(db.columns("w")).toEqual(["a", "b", "c", "d"]);
    expect(db.columns("nokey")).toEqual(["a", "b", "c"]);
    expect(db.has("T")).toBe(true);
    expect(db.has("missing")).toBe(false);
    expect(() => [...db.rows("missing")]).toThrow(SqliteError);
  });

  it("refuses what is not a database", () => {
    expect(() => new SqliteFile(new Uint8Array(0))).toThrow(SqliteError);
    expect(() => new SqliteFile(new Uint8Array(4096))).toThrow(SqliteError);
    expect(() => new SqliteFile(new TextEncoder().encode("PK\u0003\u0004".repeat(500)))).toThrow(SqliteError);
  });

  it("refuses UTF-16 text and nonsense page sizes", () => {
    const bytes = open("s4096");
    const utf16 = bytes.slice();
    new DataView(utf16.buffer).setUint32(56, 2);
    expect(() => new SqliteFile(utf16)).toThrow(/UTF-8/);
    const odd = bytes.slice();
    new DataView(odd.buffer).setUint16(16, 1000);
    expect(() => new SqliteFile(odd)).toThrow(SqliteError);
  });

  it("says so when the file was cut short, and does not hang or crash on a tree that loops", () => {
    const bytes = open("s4096");
    const cut = new SqliteFile(bytes.slice(0, Math.floor(bytes.length / 2)));
    expect(() => [...cut.rows("big")]).toThrow(SqliteError);

    // Every interior page of a table points to itself.
    const loop = open("s512");
    const view = new DataView(loop.buffer);
    for (let page = 1; page * 512 <= loop.length; page++) {
      const head = (page - 1) * 512 + (page === 1 ? 100 : 0);
      if (loop[head] === 0x05 && view.getUint16(head + 3) > 0) view.setUint32(head + 12, page);
    }
    expect(() => [...new SqliteFile(loop).rows("big")]).toThrow(SqliteError);
  });

  it("only ever fails with its own error, whatever bytes of a file are wrong", () => {
    const original = open("s512");
    let seed = 7;
    const next = (n: number) => (seed = (seed * 1103515245 + 12345) % 2 ** 31) % n;
    for (let round = 0; round < 80; round++) {
      const bytes = original.slice();
      for (let i = 0; i < 1 + (round % 12); i++) bytes[next(bytes.length)] = next(256);
      try {
        const db = new SqliteFile(bytes);
        for (const table of ["t", "w", "big", "k"]) if (db.has(table)) for (const _ of db.rows(table));
      } catch (error) {
        expect(error).toBeInstanceOf(SqliteError);
      }
    }
  });
});
