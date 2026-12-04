import "server-only";
import type { Db } from "./schema";
import { createSeed } from "./seed";

/**
 * In-memory store seeded with demo data. Kept on globalThis so Next.js dev HMR does not
 * reset mutations on every edit. Replace this module with a real client (Prisma / Drizzle /
 * Mongoose) — the DAL is the only consumer.
 */
const g = globalThis as unknown as { __learnioDb?: Db };

export const db: Db = (g.__learnioDb ??= createSeed());

let counter = 0;
export function newId(prefix: string): string {
  counter += 1;
  return `${prefix}-${Date.now().toString(36)}${counter.toString(36)}`;
}
