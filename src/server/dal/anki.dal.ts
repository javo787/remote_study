import "server-only";
import { createHash } from "node:crypto";
import { AnkiError, convertCollection, listDecks, openPackage, type AnkiCollection, type AnkiErrorCode, type Conversion, type DeckChoice, type RangeSource } from "@/lib/anki";
import { DEFAULT_MAX_FILE_MB, extensionOf } from "@/lib/library";
import { can } from "@/lib/rbac";
import { getCurrentUser } from "@/server/auth";
import { newId } from "@/server/db";
import { NotFoundError } from "@/server/errors";
import { getStorage, type Storage } from "@/server/storage";
import { rangesOf } from "@/server/storage/ranges";
import { CardsError, ownDeck, type PackageErrorCode } from "./cards.core";
import { addCards, checkCards } from "./decks.dal";

/**
 * Cards from Anki. A teacher exports a deck from Anki (File -> Export, "Anki Deck Package" .apkg or the whole
 * collection .colpkg) and picks the file; the browser sends it straight to the bucket the library uses, like a library
 * file. This server then reads only what it needs from there (the end of the zip, where the directory is, and the one
 * entry that holds the notes), turns the notes into cards and adds them to the deck.
 *
 * Only senior teachers and admins may do this (`cards:import`); a learner never gets the file, only the cards through the
 * study screen.
 *
 * Nothing is remembered in the database: the file's name in the bucket says whose it is and for which deck
 * (`imports/<person>/<deck>/<id>.apkg`), and every step checks that against the signed-in person. A file that was never
 * imported is removed by the next person who starts an upload once it is a day old, and the bucket may be given a
 * lifecycle rule for the prefix `imports/` as well (README).
 */

const PREFIX = "imports/";
const PACKAGE = /^imp-[0-9a-f]{12}\.(?:apkg|colpkg)$/;
const STALE_MS = 24 * 3600_000;
const SWEEP_EVERY_MS = 10 * 60_000;

/** A package may be as big as a library file (one with pictures and sound easily is); only its collection is read. */
const maxPackageBytes = () => (Number(process.env.LIBRARY_MAX_FILE_MB) || DEFAULT_MAX_FILE_MB) * 1024 * 1024;

/** Whether this server has a bucket to receive packages: without one the screen offers text files only. */
export const packagesReady = (): boolean => getStorage() !== null;

export interface ImportOptions {
  /** The signed-in person may bring cards in (text, pasted or uploaded, and packages). */
  allowed: boolean;
  /** ...and may send Anki packages, which needs the bucket as well. */
  packages: boolean;
}

/** What the cards screen offers the signed-in person; the steps below check again, this only decides what is shown. */
export async function importOptions(): Promise<ImportOptions> {
  const user = await getCurrentUser();
  const allowed = !!user && can(user.role, "cards:import");
  return { allowed, packages: allowed && packagesReady() };
}

function storageOrThrow(): Storage {
  const storage = getStorage();
  if (!storage) throw new CardsError("noStorage");
  return storage;
}

/** A failure of the storage service becomes one error the screen can explain; the reason goes to the server log. */
async function inStorage<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    console.error("[cards] storage", error);
    throw new CardsError("storage");
  }
}

/** Ids made by this app are safe in a file name; anything else (a seeded or imported account) is replaced by a hash. */
const part = (value: string) => (/^[\w-]{1,64}$/.test(value) ? value : createHash("sha256").update(value).digest("hex").slice(0, 16));

/** Only the person who got the address, for this deck, may look at or import the file under it. */
function ownKey(key: string, userId: string, deckId: string): string {
  const prefix = `${PREFIX}${part(userId)}/${part(deckId)}/`;
  if (!key.startsWith(prefix) || !PACKAGE.test(key.slice(prefix.length))) throw new NotFoundError();
  return key;
}

/* -------------------------------------------------------------------------- */
/* Step 1: an address to upload to                                            */
/* -------------------------------------------------------------------------- */

export interface ImportTicket {
  /** What to ask for in the next steps. */
  key: string;
  /** The address the browser PUTs the file to. */
  url: string;
  /** The browser must send exactly these with the file. */
  headers: Record<string, string>;
}

let sweptAt = 0;

/** Files uploaded and then forgotten (the tab was closed, the phone lost its network) do not stay in the bucket for ever. */
async function dropStaleImports(storage: Storage, at: number): Promise<void> {
  if (at - sweptAt < SWEEP_EVERY_MS) return;
  sweptAt = at;
  try {
    const stale = (await storage.list(PREFIX)).filter((file) => at - file.modified > STALE_MS).slice(0, 100);
    await Promise.all(stale.map((file) => storage.remove(file.key).catch((error) => console.error("[cards] stale import not removed", file.key, error))));
  } catch (error) {
    console.error("[cards] stale imports not listed", error);
  }
}

export async function createImportUpload(deckId: string, file: { name: string; size: number }, now = new Date()): Promise<ImportTicket> {
  const { user } = await ownDeck(deckId, "cards:import");
  const storage = storageOrThrow();
  const ext = extensionOf(file.name);
  if (ext !== "apkg" && ext !== "colpkg") throw new CardsError("badType");
  if (!Number.isSafeInteger(file.size) || file.size <= 0) throw new CardsError("notAnki");
  if (file.size > maxPackageBytes()) throw new CardsError("fileTooBig");
  await dropStaleImports(storage, +now);

  const key = `${PREFIX}${part(user.id)}/${part(deckId)}/${newId("imp")}.${ext}`;
  const headers = { "content-type": "application/octet-stream" };
  // With the length signed, the bucket refuses a file of any other size.
  const url = await inStorage(() => storage.uploadUrl(key, { ...headers, "content-length": String(file.size) }));
  return { key, url, headers };
}

/* -------------------------------------------------------------------------- */
/* Step 2: look inside                                                        */
/* -------------------------------------------------------------------------- */

const PACKAGE_ERRORS: Record<AnkiErrorCode, PackageErrorCode> = {
  notPackage: "notAnki",
  unsupported: "unsupportedAnki",
  tooBig: "ankiTooBig",
  damaged: "damagedAnki",
};

async function openStaged(storage: Storage, key: string): Promise<AnkiCollection> {
  const size = await inStorage(() => storage.size(key));
  if (size === null) throw new CardsError("uploadMissing");
  if (!Number.isSafeInteger(size) || size <= 0) throw new CardsError("notAnki");
  if (size > maxPackageBytes()) throw new CardsError("fileTooBig");
  const file = rangesOf(storage, key, size);
  // A failing bucket is the bucket's fault, not the file's: it must not look like a damaged package.
  const source: RangeSource = { size, read: (start, end) => inStorage(() => file.read(start, end)) };
  try {
    return await openPackage(source);
  } catch (error) {
    if (!(error instanceof AnkiError)) throw error;
    console.warn("[cards] package", error.message);
    throw new CardsError(PACKAGE_ERRORS[error.code]);
  }
}

/** A deck of the file, or `null` for all of it. A deck that is not in the file is an error, not "everything". */
function chosen(decks: readonly DeckChoice[], pick: string | null): string | null {
  if (pick === null) return null;
  if (!decks.some((deck) => deck.id === pick)) throw new NotFoundError();
  return pick;
}

const clip = (text: string) => (text.length > 160 ? `${text.slice(0, 159)}…` : text);

export interface ImportPreview {
  /** Decks in the file that have cards, a parent before its children; `cards` counts the decks inside too. */
  decks: DeckChoice[];
  /** The deck whose cards are described below; `null` for all of the file. */
  picked: string | null;
  /** The choice is too big to look through: a smaller deck has to be picked. */
  tooMany: boolean;
  /** Cards in Anki for this choice. */
  found: number;
  /** Cards that came out of them. */
  ready: number;
  /** Of those, new to this deck. */
  add: number;
  /** Of those, already in this deck. */
  duplicates: number;
  /** How many more cards this deck can take. */
  room: number;
  /** Cards that were not carried over, by reason. */
  left: Conversion["left"];
  /** Pictures and sounds in the notes that were not carried over. */
  media: Conversion["media"];
  /** The first few cards, as they will be written. */
  sample: Array<{ front: string; back: string }>;
}

/** What importing the file (or one deck of it) into this deck would do. Reads the file, changes nothing. */
export async function previewImport(deckId: string, key: string, pick: string | null = null): Promise<ImportPreview> {
  const { user } = await ownDeck(deckId, "cards:import");
  const storage = storageOrThrow();
  ownKey(key, user.id, deckId);

  const collection = await openStaged(storage, key);
  const decks = listDecks(collection);
  if (!decks.length) throw new CardsError("emptyAnki");
  const picked = chosen(decks, pick);
  const conversion = convertCollection(collection, picked);
  const fit = await checkCards(deckId, conversion.cards);
  return {
    decks,
    picked,
    tooMany: conversion.tooMany,
    found: conversion.found,
    ready: conversion.cards.length,
    add: fit.add,
    duplicates: fit.duplicates,
    room: fit.room,
    left: conversion.left,
    media: conversion.media,
    sample: conversion.cards.slice(0, 5).map((card) => ({ front: clip(card.front), back: clip(card.back) })),
  };
}

/* -------------------------------------------------------------------------- */
/* Step 3: add the cards                                                      */
/* -------------------------------------------------------------------------- */

export interface PackageOutcome {
  added: number;
  /** Cards the deck already had. */
  duplicates: number;
  /** Cards of the file that were not carried over. */
  skipped: number;
}

/**
 * Adds the cards of the file (or of one deck of it) to the deck. The file is read again here: the browser never sends
 * cards, only the name of the file and the deck it chose, so what is added is what this server saw.
 */
export async function importFromPackage(deckId: string, key: string, pick: string | null = null, now = new Date()): Promise<PackageOutcome> {
  const { user } = await ownDeck(deckId, "cards:import");
  const storage = storageOrThrow();
  ownKey(key, user.id, deckId);

  const collection = await openStaged(storage, key);
  const picked = chosen(listDecks(collection), pick);
  const conversion = convertCollection(collection, picked);
  if (conversion.tooMany) throw new CardsError("ankiTooMany");
  if (!conversion.cards.length) throw new CardsError("emptyAnki");

  const outcome = await addCards(deckId, conversion.cards, now);
  await storage.remove(key).catch((error) => console.error("[cards] imported file not removed", key, error));
  const { empty, tooLong, duplicate, unsupported } = conversion.left;
  return { added: outcome.added, duplicates: outcome.duplicates, skipped: empty + tooLong + duplicate + unsupported };
}

/** The teacher chose another file or changed their mind: the one in the bucket is no longer needed. */
export async function discardImport(deckId: string, key: string): Promise<void> {
  const { user } = await ownDeck(deckId, "cards:import");
  const storage = storageOrThrow();
  ownKey(key, user.id, deckId);
  await inStorage(() => storage.remove(key));
}
