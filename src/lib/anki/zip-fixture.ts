import { deflateRawSync } from "node:zlib";

/**
 * A zip writer for tests: the zips Anki makes are fixed, but the reader must also stand a comment at the end, a zip64
 * end record, encrypted or oddly compressed entries and files that are cut short. Not used by the app.
 */
export interface ZipFileSpec {
  name: string;
  data: Uint8Array;
  /** 0 stores, 8 deflates (the default); anything else is written as given, to test what is refused. */
  method?: number;
  flags?: number;
  /** What the directory claims about the unpacked size, if it should lie. */
  claimedSize?: number;
}

const TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = TABLE[(crc ^ byte) & 0xff]! ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

export function makeZip(files: ZipFileSpec[], options: { comment?: string; zip64?: boolean } = {}): Uint8Array {
  const parts: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  const push = (chunk: Uint8Array) => {
    parts.push(chunk);
    offset += chunk.length;
  };
  const header = (size: number, write: (view: DataView) => void) => {
    const bytes = new Uint8Array(size);
    write(new DataView(bytes.buffer));
    return bytes;
  };
  const encoder = new TextEncoder();

  for (const file of files) {
    const method = file.method ?? 8;
    const packed = method === 8 ? new Uint8Array(deflateRawSync(file.data)) : file.data;
    const name = encoder.encode(file.name);
    const flags = file.flags ?? 0;
    const crc = crc32(file.data);
    const size = file.claimedSize ?? file.data.length;
    const at = offset;
    push(
      header(30 + name.length, (v) => {
        v.setUint32(0, 0x04034b50, true);
        v.setUint16(4, 20, true);
        v.setUint16(6, flags, true);
        v.setUint16(8, method, true);
        v.setUint16(12, 0x21, true);
        v.setUint32(14, crc, true);
        v.setUint32(18, packed.length, true);
        v.setUint32(22, size, true);
        v.setUint16(26, name.length, true);
        new Uint8Array(v.buffer).set(name, 30);
      }),
    );
    push(packed);
    central.push(
      header(46 + name.length, (v) => {
        v.setUint32(0, 0x02014b50, true);
        v.setUint16(4, 20, true);
        v.setUint16(6, 20, true);
        v.setUint16(8, flags, true);
        v.setUint16(10, method, true);
        v.setUint16(14, 0x21, true);
        v.setUint32(16, crc, true);
        v.setUint32(20, packed.length, true);
        v.setUint32(24, size, true);
        v.setUint16(28, name.length, true);
        v.setUint32(42, at, true);
        new Uint8Array(v.buffer).set(name, 46);
      }),
    );
  }

  const directoryAt = offset;
  for (const entry of central) push(entry);
  const directorySize = offset - directoryAt;
  const comment = encoder.encode(options.comment ?? "");

  if (options.zip64) {
    const recordAt = offset;
    push(
      header(56, (v) => {
        v.setUint32(0, 0x06064b50, true);
        v.setBigUint64(4, 44n, true);
        v.setUint16(12, 45, true);
        v.setUint16(14, 45, true);
        v.setBigUint64(24, BigInt(files.length), true);
        v.setBigUint64(32, BigInt(files.length), true);
        v.setBigUint64(40, BigInt(directorySize), true);
        v.setBigUint64(48, BigInt(directoryAt), true);
      }),
    );
    push(
      header(20, (v) => {
        v.setUint32(0, 0x07064b50, true);
        v.setBigUint64(8, BigInt(recordAt), true);
        v.setUint32(16, 1, true);
      }),
    );
  }
  push(
    header(22 + comment.length, (v) => {
      v.setUint32(0, 0x06054b50, true);
      v.setUint16(8, options.zip64 ? 0xffff : files.length, true);
      v.setUint16(10, options.zip64 ? 0xffff : files.length, true);
      v.setUint32(12, options.zip64 ? 0xffffffff : directorySize, true);
      v.setUint32(16, options.zip64 ? 0xffffffff : directoryAt, true);
      v.setUint16(20, comment.length, true);
      new Uint8Array(v.buffer).set(comment, 22);
    }),
  );

  const out = new Uint8Array(offset);
  let at = 0;
  for (const chunk of parts) {
    out.set(chunk, at);
    at += chunk.length;
  }
  return out;
}
