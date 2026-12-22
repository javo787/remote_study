import type { Storage } from "./index";

/** One request to the bucket asks for at most this much: each has its own time limit, and a failure costs little. */
export const PIECE_BYTES = 4 * 1024 * 1024;

/** A stored file as a reader of zip files wants it: any range at once, fetched from the bucket in pieces. */
export interface Ranges {
  readonly size: number;
  /** The bytes from `start` to `end`, both included; an `end` past the end of the file is cut to it. */
  read(start: number, end: number): Promise<Uint8Array>;
}

export function rangesOf(storage: Pick<Storage, "read">, key: string, size: number, piece = PIECE_BYTES): Ranges {
  return {
    size,
    async read(start, end) {
      const last = Math.min(end, size - 1);
      if (start > last) return new Uint8Array(0);
      // The size is known, so the answer is allocated once and filled piece by piece.
      const out = new Uint8Array(last - start + 1);
      for (let at = start; at <= last; at += piece) {
        const to = Math.min(at + piece - 1, last);
        const bytes = await storage.read(key, at, to);
        // A file that changed while it was being read is not worth reading on.
        if (bytes.length !== to - at + 1) throw new Error(`short read of ${key}: ${bytes.length} of ${to - at + 1} bytes from ${at}`);
        out.set(bytes, at - start);
      }
      return out;
    },
  };
}
