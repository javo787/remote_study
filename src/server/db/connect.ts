import "server-only";
import { MongoClient, type Db } from "mongodb";

/**
 * One MongoClient per Node process, cached on globalThis so Next.js dev HMR and repeated
 * server-side renders never open a new pool (Atlas M0 caps out at 500 connections).
 */
const g = globalThis as unknown as { __learnioMongo?: Promise<MongoClient> };

export function getMongoClient(uri: string): Promise<MongoClient> {
  if (!g.__learnioMongo) {
    const client = new MongoClient(uri, {
      maxPoolSize: Number(process.env.MONGODB_POOL_SIZE ?? 10),
      serverSelectionTimeoutMS: 8_000,
      // Optional fields that are `undefined` are simply not stored.
      ignoreUndefined: true,
    });
    g.__learnioMongo = client.connect().catch((err) => {
      g.__learnioMongo = undefined; // let the next request retry instead of caching the failure
      throw err;
    });
  }
  return g.__learnioMongo;
}

export async function getMongoDb(uri: string): Promise<Db> {
  const client = await getMongoClient(uri);
  return client.db(process.env.MONGODB_DB || "learnio");
}
