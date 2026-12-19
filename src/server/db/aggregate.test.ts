import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { dropScratchDatabase, emptyStore } from "./test-store";
import type { Store } from "./types";

let store: Store;

afterAll(dropScratchDatabase);

beforeEach(async () => {
  store = await emptyStore();
  const rows = [
    ["e1", "c1", "s1"],
    ["e2", "c1", "s2"],
    ["e3", "c2", "s1"],
    ["e4", "c3", "s3"],
  ] as const;
  for (const [id, courseId, studentId] of rows) await store.enrollments.insert({ id, courseId, studentId, lessonsDone: 0, enrolledAt: "2026-12-01T00:00:00.000Z" });
});

const byKey = (rows: Array<{ _id: string; n: number }>) => Object.fromEntries(rows.map((r) => [r._id, r.n]));

// The same expectations run against MongoDB (`npm run test:mongo`) and the in-memory twin, so the two cannot drift apart.
describe("aggregate", () => {
  it("counts per group inside the filter", async () => {
    const rows = await store.enrollments.aggregate<{ _id: string; n: number }>([{ $match: { courseId: { $in: ["c1", "c2"] } } }, { $group: { _id: "$courseId", n: { $sum: 1 } } }]);
    expect(byKey(rows)).toEqual({ c1: 2, c2: 1 });
  });

  it("counts different values, so a student in two courses counts once", async () => {
    const rows = await store.enrollments.aggregate<{ n: number }>([{ $group: { _id: "$studentId" } }, { $count: "n" }]);
    expect(rows).toEqual([{ n: 3 }]);
  });

  it("returns no row, not a zero, when there is nothing to count", async () => {
    const rows = await store.enrollments.aggregate<{ n: number }>([{ $match: { courseId: "nope" } }, { $group: { _id: "$studentId" } }, { $count: "n" }]);
    expect(rows).toEqual([]);
    expect(await store.enrollments.aggregate([{ $match: { courseId: "nope" } }, { $group: { _id: "$courseId", n: { $sum: 1 } } }])).toEqual([]);
  });

  it("does not expose or change what is stored", async () => {
    const [row] = await store.enrollments.aggregate<{ _id: string }>([{ $group: { _id: "$courseId" } }, { $sort: { _id: 1 } }, { $limit: 1 }]);
    expect(row).toEqual({ _id: "c1" });
    expect(await store.enrollments.count()).toBe(4);
  });
});
