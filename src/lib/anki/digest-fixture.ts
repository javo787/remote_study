import { createHash } from "node:crypto";
import type { SqliteFile, SqlValue } from "./sqlite";

/**
 * For the tests of the SQLite reader: a fingerprint of a table that does not depend on how it was read. SQLite itself
 * (Python's `sqlite3`) computed the expected ones, in `__fixtures__/sqlite/expected.json`. JavaScript has one kind of
 * number, so a whole number is "n<digits>" however it was stored; integers past 2^53 are "i<digits>"; any other real
 * is "f" and its eight bytes. Not used by the app.
 */
const sha = (text: string) => createHash("sha256").update(text, "utf8").digest("hex");

function canonical(value: SqlValue | undefined): string {
  if (value === null || value === undefined) return "N";
  if (typeof value === "bigint") return `i${value}`;
  if (typeof value === "number") {
    if (Object.is(value, -0)) return "nz";
    if (Number.isSafeInteger(value)) return `n${value}`;
    const bytes = Buffer.alloc(8);
    bytes.writeDoubleBE(value);
    return `f${bytes.toString("hex")}`;
  }
  if (typeof value === "string") return `t${Buffer.byteLength(value)}:${value}`;
  return `b${value.length}:${Buffer.from(value).toString("hex")}`;
}

export function digestOf(db: SqliteFile, table: string) {
  const columns = db.columns(table);
  const rows = [...db.rows(table)].map((row) => sha(columns.map((c) => canonical(row[c])).join("|")));
  return { columns, count: rows.length, digest: sha(rows.sort().join("\n")) };
}
