import { describe, expect, it } from "vitest";
import { PIECE_BYTES, rangesOf } from "./ranges";

const bytes = Uint8Array.from({ length: 100 }, (_, i) => i);

/** A bucket with one file that remembers each request made to it. */
function bucket(file: Uint8Array = bytes, answer: (start: number, end: number) => Uint8Array = (start, end) => file.slice(start, end + 1)) {
  const asked: Array<[start: number, end: number]> = [];
  return {
    asked,
    storage: {
      read: async (_key: string, start: number, end: number) => {
        asked.push([start, end]);
        return answer(start, end);
      },
    },
  };
}

describe("a stored file read by ranges", () => {
  it("gives exactly the range asked for, whatever the size of the pieces", async () => {
    for (const piece of [1, 2, 3, 7, 16, 99, 100, 101, 4096]) {
      const file = rangesOf(bucket().storage, "k", bytes.length, piece);
      for (const [start, end] of [[0, 0], [0, 99], [5, 5], [3, 40], [40, 99], [98, 99], [99, 99], [10, 10 + piece], [17, 17 + piece - 1]] as const) {
        expect([...(await file.read(start, Math.min(end, 99)))], `piece ${piece}, bytes ${start}-${end}`).toEqual([...bytes.slice(start, Math.min(end, 99) + 1)]);
      }
    }
  });

  it("asks the bucket for pieces that follow each other and are never bigger than the size set", async () => {
    const { asked, storage } = bucket();
    await rangesOf(storage, "k", bytes.length, 30).read(5, 94);
    expect(asked).toEqual([[5, 34], [35, 64], [65, 94]]);
    asked.length = 0;
    await rangesOf(storage, "k", bytes.length, 30).read(0, 99);
    expect(asked).toEqual([[0, 29], [30, 59], [60, 89], [90, 99]]);
    expect(PIECE_BYTES).toBe(4 * 1024 * 1024);
  });

  it("asks for nothing at all when nothing is wanted", async () => {
    const { asked, storage } = bucket();
    const file = rangesOf(storage, "k", bytes.length, 30);
    expect([...(await file.read(100, 120))]).toEqual([]);
    expect([...(await file.read(200, 300))]).toEqual([]);
    expect(asked).toEqual([]);
  });

  it("cuts a range that runs past the end of the file", async () => {
    const { asked, storage } = bucket();
    expect([...(await rangesOf(storage, "k", bytes.length, 30).read(90, 5000))]).toEqual([...bytes.slice(90)]);
    expect(asked).toEqual([[90, 99]]);
  });

  it("is an error when the bucket gives less than was asked: the file has changed", async () => {
    const { storage } = bucket(bytes, (start, end) => bytes.slice(start, end));
    await expect(rangesOf(storage, "imports/a.apkg", bytes.length, 30).read(0, 50)).rejects.toThrow("short read of imports/a.apkg");
  });

  it("passes on what the bucket says when it fails", async () => {
    const storage = { read: async () => Promise.reject(new Error("storage GET 503 SlowDown")) };
    await expect(rangesOf(storage, "k", 10).read(0, 5)).rejects.toThrow("503");
  });
});
