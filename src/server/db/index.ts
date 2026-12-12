import "server-only";
import { randomBytes } from "node:crypto";
import { openMemoryStore } from "./memory";
import { openMongoStore } from "./mongo";
import { seedBase, seedIfEmpty } from "./seed-store";
import type { Store } from "./types";

export type { Col, Filter, Store } from "./types";
export { patch } from "./types";

/**
 * The data store. With `MONGODB_URI` set it is MongoDB (Atlas); without it an in-memory twin is
 * used so the app still runs locally. Opened once per process and cached on globalThis.
 */
const g = globalThis as unknown as { __learnioStore?: Promise<Store> };

/**
 * Demo users all share a public password, so a real database gets them only when asked (`SEED_DEMO=true`).
 * The in-memory store of a local run has them unless switched off.
 */
export const demoDataEnabled = () => process.env.SEED_DEMO === "true" || (!process.env.MONGODB_URI && process.env.SEED_DEMO !== "false");

async function open(): Promise<Store> {
  const uri = process.env.MONGODB_URI;
  let store: Store;
  if (uri) {
    store = await openMongoStore(uri);
  } else {
    if (process.env.NODE_ENV === "production") {
      console.warn("[learnio] MONGODB_URI is not set — using the in-memory store. Data is lost on restart.");
    }
    store = openMemoryStore();
  }
  if (demoDataEnabled()) await seedIfEmpty(store);
  else await seedBase(store);
  return store;
}

export function getStore(): Promise<Store> {
  if (!g.__learnioStore) {
    g.__learnioStore = open().catch((err) => {
      g.__learnioStore = undefined; // retry on the next request
      throw err;
    });
  }
  return g.__learnioStore;
}

export function newId(prefix: string): string {
  return `${prefix}-${randomBytes(6).toString("hex")}`;
}
