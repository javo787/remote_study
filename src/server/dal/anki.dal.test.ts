import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { makeZip } from "@/lib/anki/zip-fixture";
import { memorySource, openZip } from "@/lib/anki/zip";
import type { Storage } from "@/server/storage";
import type { Role } from "@/types";

// Who is "signed in" for the next call (`null`: nobody).
let current: { id: string; role: Role; name: string; email: string; hue: number } | null;

vi.mock("@/server/auth", () => ({
  getCurrentUser: async () => current,
  assertPermission: async (permission: string) => {
    const { can } = await import("@/lib/rbac");
    const { ForbiddenError, UnauthorizedError } = await import("@/server/errors");
    if (!current) throw new UnauthorizedError();
    if (!can(current.role, permission as never)) throw new ForbiddenError();
    return current;
  },
}));
vi.mock("@/server/notify", () => ({ notifyUsers: vi.fn() }));

// A bucket that lives in memory and remembers how it was asked.
const bucket = vi.hoisted(() => ({
  on: true,
  broken: false,
  listFails: false,
  files: new Map<string, { bytes: Uint8Array; modified: number }>(),
  reads: [] as Array<{ key: string; start: number; end: number }>,
  listed: 0,
}));

vi.mock("@/server/storage", () => {
  const fake: Storage = {
    uploadUrl: async (key, headers) => `https://bucket.test/put/${key}?${new URLSearchParams(headers)}`,
    downloadUrl: async () => "https://bucket.test/get",
    size: async (key) => bucket.files.get(key)?.bytes.length ?? null,
    firstBytes: async (key, count) => bucket.files.get(key)!.bytes.slice(0, count),
    read: async (key, start, end) => {
      bucket.reads.push({ key, start, end });
      if (bucket.broken) throw new Error("storage GET 503 SlowDown");
      const file = bucket.files.get(key);
      if (!file) throw new Error("storage GET 404 NoSuchKey");
      return file.bytes.slice(start, end + 1);
    },
    list: async (prefix) => {
      bucket.listed++;
      if (bucket.listFails) throw new Error("storage GET 503 SlowDown");
      return [...bucket.files].filter(([key]) => key.startsWith(prefix)).map(([key, file]) => ({ key, size: file.bytes.length, modified: file.modified }));
    },
    remove: async (key) => void bucket.files.delete(key),
    allowsUploadFrom: async () => true,
    setCors: async () => {},
  };
  return { getStorage: () => (bucket.on ? fake : null) };
});

// Only to be able to say "this file holds too many cards" or "nothing in it is a card" without building such a file.
const forced = vi.hoisted(() => ({ mode: "real" as "real" | "tooMany" | "nothing" }));
vi.mock("@/lib/anki", async (original) => {
  const real = await original<typeof import("@/lib/anki")>();
  const none = { empty: 0, tooLong: 0, duplicate: 0, unsupported: 0 };
  return {
    ...real,
    convertCollection: (collection: Parameters<typeof real.convertCollection>[0], deckId: string | null) =>
      forced.mode === "tooMany"
        ? { cards: [], found: 20_001, left: none, media: { images: 0, sounds: 0 }, tooMany: true }
        : forced.mode === "nothing"
          ? { cards: [], found: 3, left: { ...none, empty: 3 }, media: { images: 0, sounds: 0 }, tooMany: false }
          : real.convertCollection(collection, deckId),
  };
});

import { NextRequest } from "next/server";
import { POST as discardRoute } from "@/app/api/cards/import/route";
import { getStore } from "@/server/db";
import { openMemoryStore } from "@/server/db/memory";
import { ForbiddenError, NotFoundError } from "@/server/errors";
import * as anki from "./anki.dal";
import { CardsError } from "./cards.core";
import * as decks from "./decks.dal";

const AT = new Date("2026-03-02T09:00:00Z");
const HOUR = 3600_000;
const fixture = (name: string) => new Uint8Array(readFileSync(new URL(`../../lib/anki/__fixtures__/${name}.apkg`, import.meta.url)));
const latest = fixture("latest");
const legacy = fixture("legacy");

const as = (id: string, role: Role) => {
  current = { id, role, name: id, email: `${id}@x.test`, hue: 0 };
};
const senior = () => as("senior", "senior");

async function newDeck(): Promise<string> {
  senior();
  return decks.saveDeck(null, { courseId: "c1", title: "Words", answerMode: "flip", newPerDay: 10, reviewsPerDay: 100 }, AT);
}

/** What the browser does after it was given the address: it puts the file there. */
async function stage(deckId: string, bytes: Uint8Array, name = "english.apkg"): Promise<string> {
  const ticket = await anki.createImportUpload(deckId, { name, size: bytes.length });
  bucket.files.set(ticket.key, { bytes, modified: Date.now() });
  return ticket.key;
}

/** Each sweep of old files is judged by the clock it is given; later tests must not meet an earlier one's. */
let hours = 0;
const later = () => new Date(Date.now() + ++hours * 24 * HOUR);

const failure = async (work: Promise<unknown>) => work.then(() => undefined, (error: unknown) => error);
const codeOf = async (work: Promise<unknown>) => ((await failure(work)) as CardsError | undefined)?.code;

beforeEach(async () => {
  (globalThis as { __learnioStore?: unknown }).__learnioStore = Promise.resolve(openMemoryStore());
  const store = await getStore();
  const joined = AT.toISOString();
  await store.courses.insert({ id: "c1", title: "English", instructorId: "senior", mentorIds: ["mentor"], status: "published", studentsCount: 0 } as never);
  await store.courses.insert({ id: "c2", title: "Maths", instructorId: "teacher", status: "published", studentsCount: 0 } as never);
  for (const [id, role] of [["senior", "senior"], ["senior2", "senior"], ["teacher", "teacher"], ["mentor", "mentor"], ["admin", "admin"], ["s1", "student"]] as const) {
    await store.users.insert({ id, name: id, email: `${id}@x.test`, role, verified: true, status: "active", joinedAt: joined, hue: 0 });
  }
  // The teacher of the second course is in the team of the first senior teacher.
  await store.users.update({ id: "teacher" }, { $set: { leadId: "senior" } });
  bucket.on = true;
  bucket.broken = false;
  bucket.listFails = false;
  bucket.files.clear();
  bucket.reads.length = 0;
  bucket.listed = 0;
  forced.mode = "real";
  delete process.env.LIBRARY_MAX_FILE_MB;
  senior();
});

/* -------------------------------------------------------------------------- */
/* An address to upload to                                                    */
/* -------------------------------------------------------------------------- */

describe("the address for the upload", () => {
  it("names a place under the person and the deck, and signs the size", async () => {
    const id = await newDeck();
    const ticket = await anki.createImportUpload(id, { name: "My Deck.APKG", size: 1234 });
    expect(ticket.key).toMatch(new RegExp(`^imports/senior/${id}/imp-[0-9a-f]{12}\\.apkg$`));
    expect(ticket.headers).toEqual({ "content-type": "application/octet-stream" });
    const url = new URL(ticket.url);
    expect(url.pathname).toBe(`/put/${ticket.key}`);
    expect(Object.fromEntries(url.searchParams)).toEqual({ "content-type": "application/octet-stream", "content-length": "1234" });
    // Two uploads never share a place.
    expect((await anki.createImportUpload(id, { name: "a.colpkg", size: 10 })).key).toMatch(/\.colpkg$/);
  });

  it("is given for packages of Anki only, and only up to the size of a library file", async () => {
    const id = await newDeck();
    for (const name of ["deck.zip", "deck.txt", "deck.apkg.exe", "apkg", ""]) expect(await codeOf(anki.createImportUpload(id, { name, size: 100 })), name).toBe("badType");
    for (const size of [0, -5, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) expect(await codeOf(anki.createImportUpload(id, { name: "a.apkg", size })), String(size)).toBe("notAnki");
    expect(await codeOf(anki.createImportUpload(id, { name: "a.apkg", size: 100 * 1024 * 1024 + 1 }))).toBe("fileTooBig");
    await expect(anki.createImportUpload(id, { name: "a.apkg", size: 100 * 1024 * 1024 })).resolves.toBeTruthy();
    process.env.LIBRARY_MAX_FILE_MB = "1";
    expect(await codeOf(anki.createImportUpload(id, { name: "a.apkg", size: 2 * 1024 * 1024 }))).toBe("fileTooBig");
  });

  it("says so when the server has no bucket", async () => {
    const id = await newDeck();
    bucket.on = false;
    expect(anki.packagesReady()).toBe(false);
    expect(await codeOf(anki.createImportUpload(id, { name: "a.apkg", size: 100 }))).toBe("noStorage");
    expect(await codeOf(anki.previewImport(id, "imports/senior/x/imp-000000000000.apkg"))).toBe("noStorage");
    bucket.on = true;
    expect(anki.packagesReady()).toBe(true);
  });

  it("goes to senior teachers and admins only, and for decks they manage", async () => {
    const id = await newDeck();
    const upload = () => anki.createImportUpload(id, { name: "a.apkg", size: 100 });
    // Students, teachers and mentors do not bring cards in, whatever their course. They add cards one at a time.
    as("s1", "student");
    await expect(upload()).rejects.toBeInstanceOf(ForbiddenError);
    as("mentor", "mentor");
    await expect(upload()).rejects.toBeInstanceOf(ForbiddenError);
    as("teacher", "teacher");
    await expect(upload()).rejects.toBeInstanceOf(ForbiddenError);
    // A senior teacher of another team has no say over this course; an admin has over every course.
    as("senior2", "senior");
    await expect(upload()).rejects.toBeInstanceOf(ForbiddenError);
    as("admin", "admin");
    await expect(upload()).resolves.toBeTruthy();
    senior();
    await expect(upload()).resolves.toBeTruthy();
    await expect(anki.createImportUpload("dk-nothere", { name: "a.apkg", size: 100 })).rejects.toBeInstanceOf(NotFoundError);
  });

  it("goes to a senior teacher for the decks of the teachers in the team", async () => {
    // The deck belongs to the course of a plain teacher: the teacher cannot import into it, the team's senior teacher can.
    as("teacher", "teacher");
    const id = await decks.saveDeck(null, { courseId: "c2", title: "Sums", answerMode: "flip", newPerDay: 10, reviewsPerDay: 100 }, AT);
    await expect(anki.createImportUpload(id, { name: "a.apkg", size: 100 })).rejects.toBeInstanceOf(ForbiddenError);
    senior();
    await expect(anki.importFromPackage(id, await stage(id, latest), null, AT)).resolves.toMatchObject({ added: 24 });
    as("teacher", "teacher");
    expect(await decks.listCards(id)).toHaveLength(24);
  });

  it("removes files that were uploaded and forgotten, when somebody starts another upload", async () => {
    const id = await newDeck();
    const t = later();
    const old = (hoursAgo: number) => ({ bytes: new Uint8Array(3), modified: +t - hoursAgo * HOUR });
    bucket.files.set("imports/u1/dk-1/imp-aaaaaaaaaaaa.apkg", old(25));
    bucket.files.set("imports/u2/dk-2/imp-bbbbbbbbbbbb.colpkg", old(48));
    bucket.files.set("imports/u3/dk-3/imp-cccccccccccc.apkg", old(2));
    bucket.files.set("materials/2026/mat-old.pdf", old(500));

    await anki.createImportUpload(id, { name: "a.apkg", size: 100 }, t);
    expect([...bucket.files.keys()].sort()).toEqual(["imports/u3/dk-3/imp-cccccccccccc.apkg", "materials/2026/mat-old.pdf"]);
  });

  it("looks for them at most every ten minutes, and a bucket that cannot be listed does not stop the upload", async () => {
    const id = await newDeck();
    const t = later();
    const upload = (at: Date) => anki.createImportUpload(id, { name: "a.apkg", size: 100 }, at);
    await upload(t);
    await upload(new Date(+t + 9 * 60_000));
    expect(bucket.listed).toBe(1);
    await upload(new Date(+t + 11 * 60_000));
    expect(bucket.listed).toBe(2);

    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      bucket.listFails = true;
      await expect(upload(new Date(+t + 30 * 60_000))).resolves.toBeTruthy();
      expect(error).toHaveBeenCalled();
    } finally {
      error.mockRestore();
    }
  });
});

/* -------------------------------------------------------------------------- */
/* Looking inside                                                             */
/* -------------------------------------------------------------------------- */

describe("what the file holds", () => {
  it("lists the decks and says what would be added and what is left out", async () => {
    const id = await newDeck();
    const preview = await anki.previewImport(id, await stage(id, latest));
    expect(preview.decks.map((d) => [d.name, d.cards])).toEqual([
      ["Biology", 4],
      ["English", 25],
      ["English::Nouns", 7],
      ["English::Spelling", 1],
      ["English::Verbs", 13],
      ["English::Verbs::Phrasal", 1],
      ["English::Words", 4],
    ]);
    expect(preview).toMatchObject({
      picked: null,
      tooMany: false,
      found: 29,
      ready: 24,
      add: 24,
      duplicates: 0,
      room: 1000,
      left: { empty: 3, tooLong: 1, duplicate: 1, unsupported: 0 },
      media: { images: 2, sounds: 2 },
    });
    expect(preview.sample).toHaveLength(5);
    expect(preview.sample.every((c) => c.front && c.back)).toBe(true);
    // Looking changes nothing: the deck is still empty and the file is still there.
    expect(await decks.listCards(id)).toEqual([]);
    expect(bucket.files.size).toBe(1);
  });

  it("reads the older kind of package the same way", async () => {
    const id = await newDeck();
    const a = await anki.previewImport(id, await stage(id, latest));
    const b = await anki.previewImport(id, await stage(id, legacy, "old.apkg"));
    expect(b).toEqual(a);
  });

  it("shows one deck of the file, together with the decks inside it", async () => {
    const id = await newDeck();
    const key = await stage(id, latest);
    const all = await anki.previewImport(id, key);
    const verbs = all.decks.find((d) => d.name === "English::Verbs")!;
    const preview = await anki.previewImport(id, key, verbs.id);
    expect(preview.picked).toBe(verbs.id);
    expect(preview.found).toBe(verbs.cards);
    expect(preview.found).toBe(13);
    expect(preview.ready).toBeLessThan(all.ready);
    expect(preview.decks).toEqual(all.decks);
  });

  it("counts what the deck already has, and what it still has room for", async () => {
    const id = await newDeck();
    await decks.addCards(id, Array.from({ length: 990 }, (_, i) => ({ front: `question ${i}`, back: `answer ${i}` })), AT);
    let preview = await anki.previewImport(id, await stage(id, latest));
    expect(preview).toMatchObject({ ready: 24, add: 24, duplicates: 0, room: 10 });

    // The cards of the file that are in the deck already are not counted again.
    const empty = await newDeck();
    await anki.importFromPackage(empty, await stage(empty, latest), null, AT);
    preview = await anki.previewImport(empty, await stage(empty, latest));
    expect(preview).toMatchObject({ ready: 24, add: 0, duplicates: 24, room: 1000 - 24 });
  });

  it("does not fetch the pictures and sounds: a few pieces of the end and of the notes are enough", async () => {
    const id = await newDeck();
    // A package of 9 MB of which the collection is 60 KB, like a deck with sound.
    const zip = await openZip(memorySource(latest), (name) => name === "collection.anki21b");
    const collection = await zip.read("collection.anki21b", 64 * 1024 * 1024);
    const big = makeZip([
      { name: "collection.anki21b", data: collection, method: 0 },
      { name: "0", data: new Uint8Array(9 * 1024 * 1024), method: 0 },
      { name: "media", data: new TextEncoder().encode("{}"), method: 0 },
    ]);
    expect(big.length).toBeGreaterThan(9 * 1024 * 1024);

    const preview = await anki.previewImport(id, await stage(id, big));
    expect(preview.ready).toBe(24);
    const fetched = bucket.reads.reduce((sum, r) => sum + (r.end - r.start + 1), 0);
    expect(fetched).toBeLessThan(collection.length + 100_000);
    expect(Math.max(...bucket.reads.map((r) => r.end - r.start + 1))).toBeLessThanOrEqual(4 * 1024 * 1024);
  });

  it("turns away what is not this person's file for this deck", async () => {
    const id = await newDeck();
    const other = await newDeck();
    const key = await stage(id, latest);

    as("admin", "admin");
    await expect(anki.previewImport(id, key)).rejects.toBeInstanceOf(NotFoundError);
    senior();
    await expect(anki.previewImport(other, key)).rejects.toBeInstanceOf(NotFoundError);
    for (const bad of [
      "materials/2026/mat-1.pdf",
      key.replace("imports/", "imports//"),
      key.replace(/imp-.*$/, "../imp-000000000000.apkg"),
      `${key}x`,
      key.replace(".apkg", ".zip"),
      `${key.slice(0, key.lastIndexOf("/"))}/nested/imp-000000000000.apkg`,
      "",
    ]) {
      await expect(anki.previewImport(id, bad), bad).rejects.toBeInstanceOf(NotFoundError);
    }
    await expect(anki.previewImport(id, key, "no-such-deck")).rejects.toBeInstanceOf(NotFoundError);
    await expect(anki.importFromPackage(id, key, "no-such-deck")).rejects.toBeInstanceOf(NotFoundError);
    // Nothing of this happened to the file.
    expect(bucket.files.has(key)).toBe(true);
    expect(await decks.listCards(id)).toEqual([]);
  });

  it("explains a file that was not uploaded, or that is not a package, or is one this server cannot open", async () => {
    const id = await newDeck();
    const ghost = (await anki.createImportUpload(id, { name: "a.apkg", size: 100 })).key;
    expect(await codeOf(anki.previewImport(id, ghost))).toBe("uploadMissing");

    const text = new TextEncoder().encode("Just a text file, not a zip at all, so it is no package of Anki.");
    expect(await codeOf(anki.previewImport(id, await stage(id, text)))).toBe("notAnki");
    expect(await codeOf(anki.previewImport(id, await stage(id, latest.slice(0, 30_000))))).toBe("notAnki");
    const noCollection = makeZip([{ name: "readme.txt", data: text }]);
    expect(await codeOf(anki.previewImport(id, await stage(id, noCollection)))).toBe("notAnki");

    const collection = (name: string, extra: Partial<Parameters<typeof makeZip>[0][number]> = {}) => makeZip([{ name, data: new Uint8Array(100).fill(7), method: 0, ...extra }]);
    expect(await codeOf(anki.previewImport(id, await stage(id, collection("collection.anki21b"))))).toBe("damagedAnki");
    expect(await codeOf(anki.previewImport(id, await stage(id, collection("collection.anki21b", { flags: 1 }))))).toBe("unsupportedAnki");
    expect(await codeOf(anki.previewImport(id, await stage(id, collection("collection.anki21b", { claimedSize: 70 * 1024 * 1024 }))))).toBe("ankiTooBig");
    // Nothing of these was added.
    expect(await decks.listCards(id)).toEqual([]);
  });

  it("says a file is too big when the bucket holds more than a file may be", async () => {
    const id = await newDeck();
    const key = await stage(id, latest);
    process.env.LIBRARY_MAX_FILE_MB = "0.01";
    expect(await codeOf(anki.previewImport(id, key))).toBe("fileTooBig");
  });

  it("tells a bucket that fails from a file that is bad, and does not leak the reason", async () => {
    const id = await newDeck();
    const key = await stage(id, latest);
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      bucket.broken = true;
      const problem = await failure(anki.previewImport(id, key));
      expect(problem).toBeInstanceOf(CardsError);
      expect((problem as CardsError).code).toBe("storage");
      expect((problem as CardsError).message).not.toContain("503");
      expect(error).toHaveBeenCalled();
    } finally {
      error.mockRestore();
    }
  });

  it("asks for a smaller deck when the choice has too many cards", async () => {
    const id = await newDeck();
    const key = await stage(id, latest);
    forced.mode = "tooMany";
    const preview = await anki.previewImport(id, key);
    expect(preview).toMatchObject({ tooMany: true, ready: 0, add: 0, room: 1000 });
    expect(preview.decks.length).toBeGreaterThan(1);
    expect(await codeOf(anki.importFromPackage(id, key))).toBe("ankiTooMany");
    expect(bucket.files.has(key)).toBe(true);
  });
});

/* -------------------------------------------------------------------------- */
/* Adding the cards                                                           */
/* -------------------------------------------------------------------------- */

describe("adding the cards", () => {
  it("adds what the preview promised and takes the file away", async () => {
    const id = await newDeck();
    const key = await stage(id, latest);
    const preview = await anki.previewImport(id, key);
    const outcome = await anki.importFromPackage(id, key, null, AT);
    expect(outcome).toEqual({ added: preview.add, duplicates: 0, skipped: 5 });
    const cards = await decks.listCards(id);
    expect(cards).toHaveLength(24);
    expect(cards.every((c) => c.front.trim() && c.back.trim())).toBe(true);
    expect(bucket.files.has(key)).toBe(false);
    // The deck's own count follows.
    expect((await decks.getDeckHead(id)).cards).toBe(24);
  });

  it("adds only the deck that was chosen", async () => {
    const id = await newDeck();
    const key = await stage(id, latest);
    const verbs = (await anki.previewImport(id, key)).decks.find((d) => d.name === "English::Verbs")!;
    const preview = await anki.previewImport(id, key, verbs.id);
    const outcome = await anki.importFromPackage(id, key, verbs.id, AT);
    expect(outcome.added).toBe(preview.add);
    expect(await decks.listCards(id)).toHaveLength(preview.add);
  });

  it("adds no card twice, however many times the file comes", async () => {
    const id = await newDeck();
    await anki.importFromPackage(id, await stage(id, latest), null, AT);
    const again = await anki.importFromPackage(id, await stage(id, legacy, "old.apkg"), null, AT);
    // Everything in it is in the deck already: nothing to add is the answer, not a second copy.
    expect(again).toEqual({ added: 0, duplicates: 24, skipped: 5 });
    expect(await decks.listCards(id)).toHaveLength(24);
  });

  it("adds nothing when the deck could not take them all, and keeps the file for another try", async () => {
    const id = await newDeck();
    await decks.addCards(id, Array.from({ length: 990 }, (_, i) => ({ front: `question ${i}`, back: `answer ${i}` })), AT);
    const key = await stage(id, latest);
    expect(await codeOf(anki.importFromPackage(id, key, null, AT))).toBe("tooManyCards");
    expect(await decks.listCards(id)).toHaveLength(990);
    expect(bucket.files.has(key)).toBe(true);

    // A smaller deck of the same file fits.
    const small = (await anki.previewImport(id, key)).decks.find((d) => d.name === "English::Spelling")!;
    await expect(anki.importFromPackage(id, key, small.id, AT)).resolves.toMatchObject({ added: expect.any(Number) });
  });

  it("is for senior teachers and admins, and for nobody else's file", async () => {
    const id = await newDeck();
    const key = await stage(id, latest);
    as("s1", "student");
    await expect(anki.importFromPackage(id, key)).rejects.toBeInstanceOf(ForbiddenError);
    await expect(anki.previewImport(id, key)).rejects.toBeInstanceOf(ForbiddenError);
    as("teacher", "teacher");
    await expect(anki.importFromPackage(id, key)).rejects.toBeInstanceOf(ForbiddenError);
    as("mentor", "mentor");
    await expect(anki.importFromPackage(id, key)).rejects.toBeInstanceOf(ForbiddenError);
    await expect(anki.previewImport(id, key)).rejects.toBeInstanceOf(ForbiddenError);
    await expect(anki.discardImport(id, key)).rejects.toBeInstanceOf(ForbiddenError);
    as("senior2", "senior");
    await expect(anki.importFromPackage(id, key)).rejects.toBeInstanceOf(ForbiddenError);
    // The admin may import into any course, but the file under this key was uploaded by somebody else.
    as("admin", "admin");
    await expect(anki.importFromPackage(id, key)).rejects.toBeInstanceOf(NotFoundError);
    expect(bucket.files.has(key)).toBe(true);
    senior();
    await expect(anki.importFromPackage(id, key, null, AT)).resolves.toMatchObject({ added: 24 });
  });

  it("refuses a choice from which no card came out, and keeps the file", async () => {
    const id = await newDeck();
    const key = await stage(id, latest);
    forced.mode = "nothing";
    expect(await codeOf(anki.importFromPackage(id, key, null, AT))).toBe("emptyAnki");
    expect(await decks.listCards(id)).toEqual([]);
    expect(bucket.files.has(key)).toBe(true);
  });
});

describe("changing one's mind", () => {
  it("removes the file from the bucket", async () => {
    const id = await newDeck();
    const key = await stage(id, latest);
    await anki.discardImport(id, key);
    expect(bucket.files.has(key)).toBe(false);
    // A second time, or when it is gone already, is no trouble.
    await expect(anki.discardImport(id, key)).resolves.toBeUndefined();
  });

  it("removes nobody else's file", async () => {
    const id = await newDeck();
    const key = await stage(id, latest);
    as("admin", "admin");
    await expect(anki.discardImport(id, key)).rejects.toBeInstanceOf(NotFoundError);
    as("s1", "student");
    await expect(anki.discardImport(id, key)).rejects.toBeInstanceOf(ForbiddenError);
    expect(bucket.files.has(key)).toBe(true);
  });
});

/* -------------------------------------------------------------------------- */
/* Changing one's mind by leaving                                             */
/* -------------------------------------------------------------------------- */

describe("a page that is left with a file waiting (POST /api/cards/import)", () => {
  const ORIGIN = "http://localhost:3000";
  const call = (body: unknown, headers: Record<string, string> = {}) =>
    discardRoute(
      new NextRequest(`${ORIGIN}/api/cards/import`, {
        method: "POST",
        headers: { "content-type": "application/json", host: "localhost:3000", ...headers },
        body: typeof body === "string" ? body : JSON.stringify(body),
      }),
    );

  it("throws the file away for the person who sent it, and says nothing when it is gone already", async () => {
    const id = await newDeck();
    const key = await stage(id, latest);
    const res = await call({ deckId: id, key }, { origin: ORIGIN });
    expect(res.status).toBe(204);
    expect(bucket.files.has(key)).toBe(false);
    expect((await call({ deckId: id, key })).status).toBe(204);
  });

  it("leaves a file alone that is not this person's, and does not say what is there", async () => {
    const id = await newDeck();
    const key = await stage(id, latest);
    as("admin", "admin");
    expect((await call({ deckId: id, key })).status).toBe(404);
    as("s1", "student");
    expect((await call({ deckId: id, key })).status).toBe(403);
    current = null;
    expect((await call({ deckId: id, key })).status).toBe(401);
    expect(bucket.files.has(key)).toBe(true);
  });

  it("does not answer to another site, or to what it cannot read", async () => {
    const id = await newDeck();
    const key = await stage(id, latest);
    expect((await call({ deckId: id, key }, { origin: "https://elsewhere.example" })).status).toBe(403);
    expect((await call({ deckId: id, key }, { origin: "null" })).status).toBe(403);
    expect((await call("not json")).status).toBe(400);
    expect((await call({ deckId: id })).status).toBe(400);
    expect((await call({ deckId: 7, key })).status).toBe(400);
    expect((await call({ deckId: id, key: "x".repeat(201) })).status).toBe(400);
    expect(bucket.files.has(key)).toBe(true);
  });

  it("says when file storage is not connected", async () => {
    const id = await newDeck();
    const key = await stage(id, latest);
    bucket.on = false;
    const res = await call({ deckId: id, key });
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ code: "noStorage" });
  });
});
