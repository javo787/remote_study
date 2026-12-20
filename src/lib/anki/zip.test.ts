import { describe, expect, it } from "vitest";
import { AnkiError } from "./errors";
import { memorySource, openZip, type RangeSource } from "./zip";
import { makeZip } from "./zip-fixture";

const bytes = (text: string) => new TextEncoder().encode(text);
const text = (data: Uint8Array) => new TextDecoder().decode(data);

/** A source that remembers what was asked of it. */
function watched(data: Uint8Array) {
  const asked: Array<[number, number]> = [];
  const source: RangeSource = {
    size: data.length,
    read: async (start, end) => {
      asked.push([start, end]);
      return data.subarray(start, end + 1);
    },
  };
  return { source, asked, total: () => asked.reduce((sum, [a, b]) => sum + (b - a + 1), 0) };
}

async function failure(work: Promise<unknown>): Promise<AnkiError> {
  try {
    await work;
  } catch (error) {
    expect(error).toBeInstanceOf(AnkiError);
    return error as AnkiError;
  }
  throw new Error("it did not fail");
}

describe("openZip", () => {
  it("reads stored and deflated entries", async () => {
    const zip = makeZip([
      { name: "a.txt", data: bytes("hello hello hello hello"), method: 8 },
      { name: "b.txt", data: bytes("stored"), method: 0 },
      { name: "empty", data: new Uint8Array(0), method: 0 },
    ]);
    const archive = await openZip(memorySource(zip));
    expect([...archive.entries.keys()]).toEqual(["a.txt", "b.txt", "empty"]);
    expect(text(await archive.read("a.txt", 1000))).toBe("hello hello hello hello");
    expect(text(await archive.read("b.txt", 1000))).toBe("stored");
    expect((await archive.read("empty", 1000)).length).toBe(0);
  });

  it("finds the directory behind a comment, even one that looks like the end of a zip", async () => {
    const zip = makeZip([{ name: "x", data: bytes("data") }], { comment: "PK\u0005\u0006 not the end ".repeat(20) });
    const archive = await openZip(memorySource(zip));
    expect(text(await archive.read("x", 100))).toBe("data");
  });

  it("asks for the end of the file and the one entry it needs, not the whole of a big package", async () => {
    const media = new Uint8Array(6 * 1024 * 1024).map((_, i) => (i * 7919) % 251);
    const zip = makeZip([
      { name: "0", data: media, method: 0 },
      { name: "1", data: media, method: 0 },
      { name: "collection.anki2", data: bytes("the database") },
      { name: "media", data: bytes("{}") },
    ]);
    const { source, asked, total } = watched(zip);
    const archive = await openZip(source, (name) => name.startsWith("collection."));
    expect([...archive.entries.keys()]).toEqual(["collection.anki2"]);
    expect(text(await archive.read("collection.anki2", 1000))).toBe("the database");
    expect(zip.length).toBeGreaterThan(12 * 1024 * 1024);
    expect(total()).toBeLessThan(100 * 1024);
    expect(asked.length).toBeLessThanOrEqual(4);
  });

  it("reads a zip64 end record", async () => {
    const zip = makeZip([{ name: "x", data: bytes("data") }], { zip64: true, comment: "c" });
    const archive = await openZip(memorySource(zip));
    expect(text(await archive.read("x", 100))).toBe("data");
  });

  it("takes only the entries asked to keep", async () => {
    const zip = makeZip([
      { name: "one", data: bytes("1") },
      { name: "two", data: bytes("2") },
    ]);
    const archive = await openZip(memorySource(zip), (name) => name === "two");
    expect(archive.has("one")).toBe(false);
    expect((await failure(archive.read("one", 10))).code).toBe("notPackage");
  });

  it("turns away what is not a zip", async () => {
    expect((await failure(openZip(memorySource(bytes("just some text, not a zip file at all"))))).code).toBe("notPackage");
    expect((await failure(openZip(memorySource(new Uint8Array(0))))).code).toBe("notPackage");
    expect((await failure(openZip(memorySource(new Uint8Array(100_000))))).code).toBe("notPackage");
    const zip = makeZip([{ name: "x", data: bytes("data") }]);
    expect((await failure(openZip(memorySource(zip.subarray(0, zip.length - 5))))).code).toBe("notPackage");
  });

  it("refuses what it cannot open, with the reason", async () => {
    const encrypted = await openZip(memorySource(makeZip([{ name: "x", data: bytes("data"), flags: 1 }])));
    expect((await failure(encrypted.read("x", 100))).code).toBe("unsupported");
    const bzip = await openZip(memorySource(makeZip([{ name: "x", data: bytes("data"), method: 12 }])));
    expect((await failure(bzip.read("x", 100))).code).toBe("unsupported");
  });

  it("refuses what is bigger than allowed, whatever the directory says", async () => {
    const zip = makeZip([{ name: "x", data: new Uint8Array(5000) }]);
    const archive = await openZip(memorySource(zip));
    expect((await failure(archive.read("x", 4000))).code).toBe("tooBig");
    // The directory says 10 bytes; the data inflates to 5000: a bomb, or a damaged file. Nothing is allocated for it.
    const lying = await openZip(memorySource(makeZip([{ name: "x", data: new Uint8Array(5000), claimedSize: 10 }])));
    expect((await failure(lying.read("x", 1000))).code).toBe("damaged");
  });

  it("notices a directory that points outside of the file and an entry that is not where it says", async () => {
    const zip = makeZip([{ name: "x", data: bytes("0123456789".repeat(100)), method: 0 }]);
    const directoryAt = new DataView(zip.buffer).getUint32(zip.length - 22 + 16, true);

    const elsewhere = zip.slice();
    new DataView(elsewhere.buffer).setUint32(directoryAt + 42, 10, true);
    const moved = await openZip(memorySource(elsewhere));
    expect((await failure(moved.read("x", 10_000))).code).toBe("damaged");

    const longer = zip.slice();
    new DataView(longer.buffer).setUint32(directoryAt + 20, 5000, true);
    new DataView(longer.buffer).setUint32(directoryAt + 24, 5000, true);
    const cutShort = await openZip(memorySource(longer));
    expect((await failure(cutShort.read("x", 10_000))).code).toBe("damaged");

    const outside = zip.slice();
    new DataView(outside.buffer).setUint32(outside.length - 6, 0xfffffff0, true);
    expect((await failure(openZip(memorySource(outside)))).code).toBe("damaged");
  });
});
