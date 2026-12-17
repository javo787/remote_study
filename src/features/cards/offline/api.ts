import type { CardsRequest } from "@/lib/srs/wire";
import type { QueueResponse, SyncResponse, TypedResponse } from "@/lib/srs/types";

/** An answer from the server, whatever its status. A request that got no answer at all throws `Offline`. */
export interface Reply {
  status: number;
  json: unknown;
}

export interface PostOptions {
  timeoutMs?: number;
  /** Lets the request outlive the page (the tab is closing). The body must stay under 64 KB. */
  keepalive?: boolean;
}

export type Post = (body: CardsRequest, options?: PostOptions) => Promise<Reply>;

/** There was no connection, or the server did not answer in time. */
export class Offline extends Error {
  constructor() {
    super("offline");
    this.name = "Offline";
  }
}

export const postCards: Post = async (body, { timeoutMs = 20_000, keepalive = false } = {}) => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch("/api/cards", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
      credentials: "same-origin",
      cache: "no-store",
      keepalive,
      signal: controller.signal,
    });
    return { status: res.status, json: await res.json().catch(() => null) };
  } catch {
    throw new Offline();
  } finally {
    clearTimeout(timer);
  }
};

/* What comes back is checked before it is trusted: a captive portal or a proxy can answer 200 with a page of its own. */

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;
const isCounts = (v: unknown): boolean => isObject(v) && typeof v.new === "number" && typeof v.learning === "number" && typeof v.review === "number";

export const isQueueResponse = (v: unknown): v is QueueResponse =>
  isObject(v) && Array.isArray(v.cards) && isCounts(v.remaining) && typeof v.answeredToday === "number" && typeof v.uid === "string" && typeof v.serverNow === "number";

export const isSyncResponse = (v: unknown, keys: readonly string[]): v is SyncResponse =>
  isObject(v) &&
  typeof v.serverNow === "number" &&
  Array.isArray(v.results) &&
  v.results.length === keys.length &&
  v.results.every((r, i) => isObject(r) && r.key === keys[i] && typeof r.status === "string");

export const isTypedResponse = (v: unknown): v is TypedResponse =>
  isObject(v) && typeof v.correct === "boolean" && typeof v.expected === "string" && typeof v.applied === "boolean" && isObject(v.next) && typeof v.next.dueIn === "number" && Array.isArray(v.next.intervals);
