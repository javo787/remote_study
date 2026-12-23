import "server-only";
import { Query, aggregate } from "mingo";
import type { Records } from "./schema";
import type { Change, Col, Filter, FindOptions, Stage, Store } from "./types";

const NAMES: ReadonlyArray<keyof Records> = [
  "users", "categories", "courses", "enrollments", "sessions", "assignments", "submissions", "reviews",
  "certificates", "transactions", "payouts", "conversations", "messages", "saved", "lessonLog", "settings",
  "notifications", "pushTokens", "activity", "tests", "attempts", "joinCodes", "attendance", "hubs", "materials",
  "decks", "cards", "cardStates", "reviewLogs", "studyDays",
];

type Row = Record<string, unknown>;

const compare = (a: unknown, b: unknown): number => {
  if (a === b) return 0;
  if (a === undefined || a === null) return -1;
  if (b === undefined || b === null) return 1;
  return (a as number | string | Date) < (b as number | string | Date) ? -1 : 1;
};

const pick = (row: Row, fields?: readonly string[]): Row => {
  if (!fields?.length) return structuredClone(row);
  const out: Row = {};
  for (const f of fields) if (row[f] !== undefined) out[f] = structuredClone(row[f]);
  return out;
};

/** "answers.q1" → the `answers` object and the key "q1", the way MongoDB reads dotted paths. */
function locate(row: Row, path: string): [Row, string] {
  const parts = path.split(".");
  let obj = row;
  for (const part of parts.slice(0, -1)) obj = (obj[part] ??= {}) as Row;
  return [obj, parts[parts.length - 1]!];
}

/**
 * In-memory twin of the MongoDB collection, using `mingo` for the same query language.
 * Lets the app run (and be tested) with no database; data is lost on restart.
 */
/** Unique keys, mirroring the unique indexes created in mongo.ts. */
const UNIQUE: Partial<Record<keyof Records, string[][]>> = {
  users: [["id"], ["email"], ["firebaseUid"]],
  pushTokens: [["id"], ["token"]],
  enrollments: [["id"], ["studentId", "courseId"]],
  certificates: [["id"], ["code"]],
  saved: [["studentId", "courseId"]],
  tests: [["id"], ["sessionId"]],
  attempts: [["id"], ["testId", "studentId", "no"]],
  joinCodes: [["id"], ["courseId"]],
  attendance: [["id"], ["sessionId", "studentId"]],
  cardStates: [["id"], ["studentId", "cardId"]],
};

class MemoryCol<T> implements Col<T> {
  readonly rows: Row[] = [];

  constructor(private readonly keys: string[][]) {}

  private match(filter: Filter): Row[] {
    return Object.keys(filter).length ? (new Query(filter).find(this.rows).all() as Row[]) : this.rows.slice();
  }

  async find(filter: Filter = {}, o: FindOptions = {}): Promise<T[]> {
    let rows = this.match(filter);
    if (o.sort) {
      const keys = Object.entries(o.sort);
      rows = rows.sort((a, b) => {
        for (const [k, dir] of keys) {
          const c = compare(a[k], b[k]);
          if (c) return c * dir;
        }
        return 0;
      });
    }
    if (o.skip) rows = rows.slice(o.skip);
    if (o.limit) rows = rows.slice(0, o.limit);
    return rows.map((r) => pick(r, o.fields)) as unknown as T[];
  }

  async findOne(filter: Filter, o: Pick<FindOptions, "fields"> = {}): Promise<T | null> {
    const row = this.match(filter)[0];
    return row ? (pick(row, o.fields) as unknown as T) : null;
  }

  async count(filter: Filter = {}) {
    return this.match(filter).length;
  }

  async insert(...docs: T[]) {
    for (const d of docs) {
      const clone = structuredClone(d as unknown as Row);
      for (const k of Object.keys(clone)) if (clone[k] === undefined) delete clone[k];
      // Mirror the unique indexes Mongo enforces, so dev and prod behave alike.
      const dup = this.keys.some((key) => key.every((k) => clone[k] !== undefined) && this.rows.some((r) => key.every((k) => r[k] === clone[k])));
      if (dup) throw Object.assign(new Error("E11000 duplicate key"), { code: 11000 });
      this.rows.push(clone);
    }
  }

  async update(filter: Filter, change: Change, o: { many?: boolean } = {}) {
    const hit = this.match(filter);
    const targets = o.many ? hit : hit.slice(0, 1);
    for (const row of targets) {
      for (const [k, v] of Object.entries(change.$set ?? {})) {
        const [obj, key] = locate(row, k);
        obj[key] = structuredClone(v);
      }
      for (const k of Object.keys(change.$unset ?? {})) {
        const [obj, key] = locate(row, k);
        delete obj[key];
      }
      for (const [k, v] of Object.entries(change.$push ?? {})) {
        const [obj, key] = locate(row, k);
        obj[key] = [...((obj[key] as unknown[] | undefined) ?? []), structuredClone(v)];
      }
      for (const [k, v] of Object.entries(change.$inc ?? {})) {
        const [obj, key] = locate(row, k);
        obj[key] = ((obj[key] as number | undefined) ?? 0) + v;
      }
    }
    return targets.length;
  }

  async remove(filter: Filter, o: { many?: boolean } = {}) {
    const hit = this.match(filter);
    const targets = new Set(o.many ? hit : hit.slice(0, 1));
    for (let i = this.rows.length - 1; i >= 0; i--) if (targets.has(this.rows[i]!)) this.rows.splice(i, 1);
    return targets.size;
  }

  async distinct<K extends keyof T & string>(field: K, filter: Filter = {}) {
    return [...new Set(this.match(filter).map((r) => r[field]))].filter((v) => v !== undefined) as Array<T[K]>;
  }

  async aggregate<R = Record<string, unknown>>(pipeline: readonly Stage[]): Promise<R[]> {
    const out = aggregate(this.rows, [...pipeline]) as Row[];
    // MongoDB returns no row at all when `$count` has nothing to count; mingo returns `{ n: 0 }`. Behave like the server.
    const counts = pipeline[pipeline.length - 1]?.$count;
    return (typeof counts === "string" && out.length === 1 && out[0]![counts] === 0 ? [] : structuredClone(out)) as unknown as R[];
  }
}

export function openMemoryStore(): Store {
  return Object.fromEntries(NAMES.map((n) => [n, new MemoryCol(UNIQUE[n] ?? [["id"]])])) as unknown as Store;
}
