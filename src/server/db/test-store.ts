import { getMongoClient } from "./connect";
import { openMemoryStore } from "./memory";
import { openMongoStore } from "./mongo";
import type { Store } from "./types";

/** `npm run test:mongo` points TEST_MONGODB_URI at a real server; without it the tests use the in-memory twin. */
export const MONGO = process.env.TEST_MONGODB_URI;
const SCRATCH = `anvil_test_${Date.now().toString(36)}_${process.pid}`;
let mongo: Store | undefined;

/** An empty store: a fresh in-memory one, or the emptied collections of a throwaway database on the real server. */
export async function emptyStore(): Promise<Store> {
  if (!MONGO) return openMemoryStore();
  process.env.MONGODB_DB = SCRATCH;
  mongo ??= await openMongoStore(MONGO);
  await Promise.all(Object.values(mongo).map((col) => col.remove({}, { many: true })));
  return mongo;
}

/** Removes the throwaway database (call from `afterAll`). */
export async function dropScratchDatabase() {
  if (!MONGO) return;
  const client = await getMongoClient(MONGO);
  const db = client.db(SCRATCH);
  // Dropping a database needs more rights than some Atlas users have; dropping its collections does not.
  await db.dropDatabase().catch(async () => {
    for (const c of await db.collections()) await c.drop();
  });
  await client.close();
}
