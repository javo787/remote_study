import * as SQLite from "expo-sqlite";
import type { Storage } from "../core/storage";

/** The phone's copy of core/storage.ts: one table of key → JSON. */
export async function openStorage(): Promise<Storage> {
  const db = await SQLite.openDatabaseAsync("anvil.db");
  await db.execAsync("PRAGMA journal_mode = WAL; CREATE TABLE IF NOT EXISTS kv (key TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL);");
  const put = "INSERT INTO kv (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value";

  return {
    async read<T>(key: string) {
      const row = await db.getFirstAsync<{ value: string }>("SELECT value FROM kv WHERE key = ?", key);
      return row ? (JSON.parse(row.value) as T) : null;
    },
    async write(key, value) {
      await db.runAsync(put, key, JSON.stringify(value));
    },
    async remove(key) {
      await db.runAsync("DELETE FROM kv WHERE key = ?", key);
    },
    async list<T>(prefix: string) {
      const rows = await db.getAllAsync<{ key: string; value: string }>("SELECT key, value FROM kv WHERE key >= ? AND key < ? ORDER BY key", prefix, `${prefix}\uffff`);
      return rows.map((r) => ({ key: r.key, value: JSON.parse(r.value) as T }));
    },
    async swap(key, value, gone) {
      await db.withExclusiveTransactionAsync(async (tx) => {
        await tx.runAsync(put, key, JSON.stringify(value));
        for (const k of gone) await tx.runAsync("DELETE FROM kv WHERE key = ?", k);
      });
    },
  };
}
