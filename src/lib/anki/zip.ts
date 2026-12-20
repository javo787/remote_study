import { inflateRawSync } from "node:zlib";
import { AnkiError } from "./errors";

/**
 * A zip file read through byte ranges. An Anki package can weigh 100 MB, almost all of it pictures and sound that
 * are not needed here; the collection inside is a few hundred kilobytes. So the file is never loaded as a whole: the
 * end (where the directory is) and the one entry wanted are fetched, which from object storage is a handful of small
 * ranged requests.
 */
export interface RangeSource {
  readonly size: number;
  /** The bytes from `start` to `end`, both included. */
  read(start: number, end: number): Promise<Uint8Array>;
}

export interface ZipEntry {
  name: string;
  method: number;
  flags: number;
  compressed: number;
  size: number;
  offset: number;
}

const END = 0x06054b50;
const END64_LOCATOR = 0x07064b50;
const END64 = 0x06064b50;
const CENTRAL = 0x02014b50;
const LOCAL = 0x04034b50;
/** The directory of 300 000 files is 16 MB; no package that matters has more. */
const MAX_DIRECTORY = 16 * 1024 * 1024;

const view = (bytes: Uint8Array) => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
const u16 = (bytes: Uint8Array, at: number) => view(bytes).getUint16(at, true);
const u32 = (bytes: Uint8Array, at: number) => view(bytes).getUint32(at, true);
function u64(bytes: Uint8Array, at: number): number {
  const value = view(bytes).getBigUint64(at, true);
  if (value > BigInt(Number.MAX_SAFE_INTEGER)) throw new AnkiError("unsupported", "zip64 sizes");
  return Number(value);
}

export class ZipArchive {
  constructor(
    private readonly source: RangeSource,
    /** Only the entries `openZip` was asked to keep. */
    readonly entries: ReadonlyMap<string, ZipEntry>,
  ) {}

  has(name: string): boolean {
    return this.entries.has(name);
  }

  /** The unpacked content of one entry. `maxBytes` bounds what it may become, whatever its header claims. */
  async read(name: string, maxBytes: number): Promise<Uint8Array> {
    const entry = this.entries.get(name);
    if (!entry) throw new AnkiError("notPackage", `no ${name}`);
    if (entry.flags & 1) throw new AnkiError("unsupported", "encrypted");
    if (entry.method !== 0 && entry.method !== 8) throw new AnkiError("unsupported", `compression ${entry.method}`);
    if (entry.size > maxBytes || entry.compressed > maxBytes) throw new AnkiError("tooBig", name);

    // The local header repeats the name and has its own extra field, so its length is read rather than assumed.
    const head = await this.source.read(entry.offset, entry.offset + 29);
    if (head.length < 30 || u32(head, 0) !== LOCAL) throw new AnkiError("damaged", "local header");
    const start = entry.offset + 30 + u16(head, 26) + u16(head, 28);
    if (start + entry.compressed > this.source.size) throw new AnkiError("damaged", "entry past the end");
    const data = entry.compressed ? await this.source.read(start, start + entry.compressed - 1) : new Uint8Array(0);
    if (data.length !== entry.compressed) throw new AnkiError("damaged", "entry cut short");

    if (entry.method === 0) {
      if (data.length !== entry.size) throw new AnkiError("damaged", "stored size");
      return data;
    }
    let out: Uint8Array;
    try {
      out = inflateRawSync(data, { maxOutputLength: Math.max(1, entry.size) });
    } catch {
      throw new AnkiError("damaged", "deflate");
    }
    if (out.length !== entry.size) throw new AnkiError("damaged", "unpacked size");
    return out;
  }
}

/** Reads the directory of the zip. `keep` says which entries to remember by name (a package may hold 100 000 files). */
export async function openZip(source: RangeSource, keep: (name: string) => boolean = () => true): Promise<ZipArchive> {
  const { size } = source;
  if (size < 22) throw new AnkiError("notPackage", "too small");

  // The end-of-directory record is the last thing in the file, followed only by a comment of up to 65 535 bytes.
  const tailStart = Math.max(0, size - (22 + 0xffff));
  const tail = await source.read(tailStart, size - 1);
  let at = -1;
  for (let i = tail.length - 22; i >= 0; i--) {
    if (u32(tail, i) === END && i + 22 + u16(tail, i + 20) === tail.length) {
      at = i;
      break;
    }
  }
  if (at < 0) throw new AnkiError("notPackage", "no end record");

  let count = u16(tail, at + 10);
  let directorySize = u32(tail, at + 12);
  let directoryAt = u32(tail, at + 16);
  if (count === 0xffff || directorySize === 0xffffffff || directoryAt === 0xffffffff) {
    // zip64: the real numbers are in a second record that the locator before the end record points to.
    if (at < 20 || u32(tail, at - 20) !== END64_LOCATOR) throw new AnkiError("unsupported", "zip64");
    const recordAt = u64(tail, at - 20 + 8);
    const record = await source.read(recordAt, recordAt + 55);
    if (record.length < 56 || u32(record, 0) !== END64) throw new AnkiError("damaged", "zip64 record");
    count = u64(record, 32);
    directorySize = u64(record, 40);
    directoryAt = u64(record, 48);
  }
  if (directorySize > MAX_DIRECTORY) throw new AnkiError("tooBig", "directory");
  if (directoryAt + directorySize > size) throw new AnkiError("damaged", "directory past the end");

  const directory =
    directoryAt >= tailStart
      ? tail.subarray(directoryAt - tailStart, directoryAt - tailStart + directorySize)
      : await source.read(directoryAt, directoryAt + directorySize - 1);
  if (directory.length !== directorySize) throw new AnkiError("damaged", "directory cut short");

  const entries = new Map<string, ZipEntry>();
  const names = new TextDecoder();
  let p = 0;
  for (let i = 0; i < count; i++) {
    if (p + 46 > directory.length || u32(directory, p) !== CENTRAL) throw new AnkiError("damaged", "directory entry");
    const nameLength = u16(directory, p + 28);
    const extraLength = u16(directory, p + 30);
    const commentLength = u16(directory, p + 32);
    if (p + 46 + nameLength > directory.length) throw new AnkiError("damaged", "directory entry");
    const name = names.decode(directory.subarray(p + 46, p + 46 + nameLength));
    if (keep(name)) {
      const compressed = u32(directory, p + 20);
      const unpacked = u32(directory, p + 24);
      const offset = u32(directory, p + 42);
      // Sizes and offsets past 4 GB would sit in an extra field; a file this server accepts is never that big.
      if (compressed === 0xffffffff || unpacked === 0xffffffff || offset === 0xffffffff) throw new AnkiError("unsupported", "zip64 entry");
      entries.set(name, { name, method: u16(directory, p + 10), flags: u16(directory, p + 8), compressed, size: unpacked, offset });
    }
    p += 46 + nameLength + extraLength + commentLength;
  }
  return new ZipArchive(source, entries);
}

/** A package that is already in memory, which is how the tests and a small upload meet the same reader. */
export function memorySource(bytes: Uint8Array): RangeSource {
  return {
    size: bytes.length,
    read: async (start, end) => bytes.subarray(start, Math.min(end + 1, bytes.length)),
  };
}
