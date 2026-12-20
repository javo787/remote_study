import "server-only";
import { headers } from "next/headers";
import { getRedis } from "@/server/cache";

/**
 * Fixed-window rate limiter.
 *  - `REDIS_URL` set → counters live in Redis, shared by every app instance.
 *  - otherwise       → a per-process map (enough for one Render / Docker instance).
 * It fails open: if Redis is unreachable the request is counted in memory instead of being refused.
 */

export interface RateResult {
  ok: boolean;
  /** Seconds until the window ends (0 when `ok`). */
  retryAfter: number;
}

interface RateRedis {
  incr(key: string): Promise<number>;
  expire(key: string, seconds: number): Promise<unknown>;
  ttl(key: string): Promise<number>;
}

const PREFIX = "learnio:rl:";
const MAX_KEYS = 5_000;
const g = globalThis as unknown as { __anvilRateMem?: Map<string, { count: number; resetAt: number }> };
const mem = (g.__anvilRateMem ??= new Map());

function memoryHit(key: string, limit: number, windowSec: number, now = Date.now()): RateResult {
  if (mem.size >= MAX_KEYS) {
    for (const [k, v] of mem) if (v.resetAt <= now) mem.delete(k);
    // Still full of live keys (a flood of distinct keys): drop the oldest rather than grow without bound.
    while (mem.size >= MAX_KEYS) mem.delete(mem.keys().next().value as string);
  }
  const entry = mem.get(key);
  if (!entry || entry.resetAt <= now) {
    mem.set(key, { count: 1, resetAt: now + windowSec * 1000 });
    return { ok: true, retryAfter: 0 };
  }
  entry.count += 1;
  if (entry.count > limit) return { ok: false, retryAfter: Math.max(1, Math.ceil((entry.resetAt - now) / 1000)) };
  return { ok: true, retryAfter: 0 };
}

/** Counts one hit on `key` and says whether it is still within `limit` hits per `windowSec` seconds. */
export async function rateLimit(key: string, limit: number, windowSec: number): Promise<RateResult> {
  const full = PREFIX + key;
  try {
    const r = (await getRedis()) as unknown as RateRedis | null;
    if (r) {
      const n = await r.incr(full);
      if (n === 1) await r.expire(full, windowSec);
      if (n <= limit) return { ok: true, retryAfter: 0 };
      let ttl = await r.ttl(full);
      if (ttl < 0) {
        await r.expire(full, windowSec); // a counter that lost its expiry would block for ever
        ttl = windowSec;
      }
      return { ok: false, retryAfter: ttl };
    }
  } catch {
    /* fall through to the in-memory counter */
  }
  return memoryHit(full, limit, windowSec);
}

/** The visitor's address: Cloudflare's header first, then the first hop of X-Forwarded-For. */
export function ipFromHeaders(h: { get(name: string): string | null }): string {
  return (
    h.get("cf-connecting-ip")?.trim() ||
    h.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    h.get("x-real-ip")?.trim() ||
    "unknown"
  );
}

/** For Server Actions and Server Components. Route handlers use `ipFromHeaders(req.headers)`. */
export async function clientIp(): Promise<string> {
  return ipFromHeaders(await headers());
}

/** Test hook: forget every in-memory counter. */
export function resetRateLimits() {
  mem.clear();
}
