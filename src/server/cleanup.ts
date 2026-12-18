import "server-only";
import { sweepUploads } from "@/server/cloudinary";
import { getStore } from "@/server/db";

let lastRun = 0;

/** Once a day, with a real database only. A new collection that stores upload URLs must be passed in here too. */
export async function cleanUploads() {
  if (!process.env.MONGODB_URI || Date.now() - lastRun < 24 * 3600_000) return;
  lastRun = Date.now();
  const { users, courses, submissions } = await getStore();
  const deleted = await sweepUploads(await users.find({}, { fields: ["id", "avatar"] }), [await courses.find(), await submissions.find({}, { fields: ["images"] })]);
  if (deleted) console.log(`[cleanup] Cloudinary: ${deleted} unused files deleted`);
}
