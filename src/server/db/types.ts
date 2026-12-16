import type { Records } from "./schema";

/** MongoDB-style filter (equality, $in, $ne, $gte/$lte, $or/$and, $regex…). */
export type Filter = Record<string, unknown>;

export interface FindOptions {
  sort?: Record<string, 1 | -1>;
  limit?: number;
  skip?: number;
  /** Projection (include-list). Always pass one when a document has heavy or secret fields. */
  fields?: readonly string[];
}

/** One stage of an aggregation pipeline (`$match`, `$group`, `$count`, `$sort`, `$limit`…), in MongoDB syntax. */
export type Stage = Record<string, unknown>;

export interface Change {
  $set?: Record<string, unknown>;
  $unset?: Record<string, true>;
  /** Appends one value to an array field. */
  $push?: Record<string, unknown>;
  /** Adds to a number field, atomically in MongoDB: two answers arriving together are both counted. */
  $inc?: Record<string, number>;
}

/** The small collection surface the DAL needs. Implemented by MongoDB and by an in-memory twin. */
export interface Col<T> {
  find(filter?: Filter, opts?: FindOptions): Promise<T[]>;
  findOne(filter: Filter, opts?: Pick<FindOptions, "fields">): Promise<T | null>;
  count(filter?: Filter): Promise<number>;
  insert(...docs: T[]): Promise<void>;
  /** Returns the number of matched documents. */
  update(filter: Filter, change: Change, opts?: { many?: boolean }): Promise<number>;
  remove(filter: Filter, opts?: { many?: boolean }): Promise<number>;
  distinct<K extends keyof T & string>(field: K, filter?: Filter): Promise<Array<T[K]>>;
  /**
   * Counting and grouping inside the database, so a page that needs a number does not read every document behind it.
   * Rows come back as the pipeline shapes them (a `$group` row keeps its key in `_id`). `$count` over nothing returns
   * no row (in both stores, as in MongoDB), so read it as `rows[0]?.n ?? 0`.
   */
  aggregate<R = Record<string, unknown>>(pipeline: readonly Stage[]): Promise<R[]>;
}

export type Store = { [K in keyof Records]: Col<Records[K]> };

/** Turns a partial object into a `$set` / `$unset` pair — `undefined` means "remove the field". */
export function patch(fields: Record<string, unknown>): Change {
  const $set: Record<string, unknown> = {};
  const $unset: Record<string, true> = {};
  for (const [k, v] of Object.entries(fields)) {
    if (v === undefined) $unset[k] = true;
    else $set[k] = v;
  }
  return { ...(Object.keys($set).length ? { $set } : {}), ...(Object.keys($unset).length ? { $unset } : {}) };
}
