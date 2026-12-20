import "server-only";

/**
 * Read-through cache for public, user-independent data (catalogue, instructors, stats).
 *  - `REDIS_URL` set  → Redis (shared by every app instance; the docker-compose stack ships one)
 *  - otherwise        → per-process in-memory map with TTL
 * The cache is strictly optional: if Redis is unreachable the loader simply runs.
 */

interface RedisLike {
  get(key: string): Promise<string | null>;
  set(key: string, value: string, mode: "EX", seconds: number): Promise<unknown>;
  scan(cursor: string, ...args: Array<string | number>): Promise<[string, string[]]>;
  del(...keys: string[]): Promise<unknown>;
}

const PREFIX = "learnio:";
const g = globalThis as unknown as {
  __learnioMemCache?: Map<string, { value: string; expires: number }>;
  __learnioInflight?: Map<string, Promise<unknown>>;
  __learnioRedis?: Promise<RedisLike | null>;
};
const mem = (g.__learnioMemCache ??= new Map());
const inflight = (g.__learnioInflight ??= new Map());

function redis(): Promise<RedisLike | null> {
  const url = process.env.REDIS_URL;
  if (!url) return Promise.resolve(null);
  g.__learnioRedis ??= import("ioredis")
    .then(({ default: Redis }) => {
      const client = new Redis(url, { maxRetriesPerRequest: 1, enableOfflineQueue: false, connectTimeout: 2_000 });
      client.on("error", () => {}); // never crash the process over a cache outage
      return client as unknown as RedisLike;
    })
    .catch(() => null);
  return g.__learnioRedis;
}

/** Shared with the rate limiter: the same lazily created connection, or null when REDIS_URL is not set. */
export { redis as getRedis };

export async function cached<T>(key: string, ttlSeconds: number, load: () => Promise<T>): Promise<T> {
  const full = PREFIX + key;
  const r = await redis();
  try {
    const hit = r ? await r.get(full) : mem.get(full) && mem.get(full)!.expires > Date.now() ? mem.get(full)!.value : null;
    if (hit) return JSON.parse(hit) as T;
  } catch {
    /* treat any cache failure as a miss */
  }
  const pending = inflight.get(full) as Promise<T> | undefined;
  if (pending) return pending; // collapse concurrent misses into one query
  const run = load()
    .then(async (value) => {
      const text = JSON.stringify(value);
      try {
        if (r) await r.set(full, text, "EX", ttlSeconds);
        else mem.set(full, { value: text, expires: Date.now() + ttlSeconds * 1000 });
      } catch {
        /* ignore */
      }
      return value;
    })
    .finally(() => inflight.delete(full));
  inflight.set(full, run);
  return run;
}

/** Drop every cached key that starts with `prefix` (call after writes that change public data). */
export async function invalidate(prefix: string): Promise<void> {
  const full = PREFIX + prefix;
  for (const k of mem.keys()) if (k.startsWith(full)) mem.delete(k);
  const r = await redis();
  if (!r) return;
  try {
    let cursor = "0";
    do {
      const [next, keys] = await r.scan(cursor, "MATCH", `${full}*`, "COUNT", 100);
      if (keys.length) await r.del(...keys);
      cursor = next;
    } while (cursor !== "0");
  } catch {
    /* ignore */
  }
}
