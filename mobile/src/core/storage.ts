/**
 * What the app keeps on the phone: a sorted key → JSON store. SQLite on the device (data/sqlite-storage.ts), a Map in
 * tests. Everything is filed under the student's id, so two students on one phone never see each other's work.
 */
export interface Storage {
  read<T>(key: string): Promise<T | null>;
  write(key: string, value: unknown): Promise<void>;
  remove(key: string): Promise<void>;
  /** Everything whose key starts with `prefix`, in key order. */
  list<T>(prefix: string): Promise<Array<{ key: string; value: T }>>;
  /** Writes `value` under `key` and removes `gone`, all or nothing. */
  swap(key: string, value: unknown, gone: readonly string[]): Promise<void>;
}

export const keys = {
  library: (uid: string) => `u:${uid}:library`,
  snapshot: (uid: string) => `u:${uid}:snapshot`,
  clock: (uid: string) => `u:${uid}:clock`,
  answers: (uid: string) => `u:${uid}:answer:`,
  /** Ordered by the time the answer was given. */
  answer: (uid: string, at: number, key: string) => `u:${uid}:answer:${String(at).padStart(15, "0")}:${key}`,
  drafts: (uid: string) => `u:${uid}:draft:`,
  draft: (uid: string, assignmentId: string) => `u:${uid}:draft:${assignmentId}`,
};

export class MemoryStorage implements Storage {
  private readonly rows = new Map<string, string>();

  async read<T>(key: string): Promise<T | null> {
    const row = this.rows.get(key);
    return row === undefined ? null : (JSON.parse(row) as T);
  }
  async write(key: string, value: unknown): Promise<void> {
    this.rows.set(key, JSON.stringify(value));
  }
  async remove(key: string): Promise<void> {
    this.rows.delete(key);
  }
  async list<T>(prefix: string): Promise<Array<{ key: string; value: T }>> {
    return [...this.rows.keys()]
      .filter((k) => k.startsWith(prefix))
      .sort()
      .map((key) => ({ key, value: JSON.parse(this.rows.get(key)!) as T }));
  }
  async swap(key: string, value: unknown, gone: readonly string[]): Promise<void> {
    this.rows.set(key, JSON.stringify(value));
    for (const k of gone) this.rows.delete(k);
  }
}
