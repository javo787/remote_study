import { AnkiError } from "./errors";

/**
 * The little of Protocol Buffers that Anki's newer databases need: a few settings of a note type and the two
 * texts of a card template are stored as protobuf messages in a BLOB. Only the wire format is read (a number, a text
 * or bytes per field number); there is no schema.
 */
export interface PbField {
  no: number;
  /** For a varint field. */
  value: number;
  /** For a length-delimited field (text, bytes, a nested message). */
  bytes: Uint8Array | null;
}

const utf8 = new TextDecoder();

export function pbFields(buffer: Uint8Array): PbField[] {
  const out: PbField[] = [];
  let p = 0;
  const varint = (): number => {
    let value = 0;
    for (let shift = 0; shift < 70; shift += 7) {
      const byte = buffer[p++];
      if (byte === undefined) throw new AnkiError("damaged", "protobuf");
      value += (byte & 0x7f) * 2 ** shift;
      if (!(byte & 0x80)) return value;
    }
    throw new AnkiError("damaged", "protobuf");
  };
  while (p < buffer.length) {
    const tag = varint();
    const no = Math.floor(tag / 8);
    switch (tag % 8) {
      case 0:
        out.push({ no, value: varint(), bytes: null });
        break;
      case 1:
        p += 8;
        break;
      case 2: {
        const length = varint();
        if (p + length > buffer.length) throw new AnkiError("damaged", "protobuf");
        out.push({ no, value: 0, bytes: buffer.subarray(p, p + length) });
        p += length;
        break;
      }
      case 5:
        p += 4;
        break;
      default:
        throw new AnkiError("damaged", "protobuf");
    }
    if (p > buffer.length) throw new AnkiError("damaged", "protobuf");
  }
  return out;
}

/** The last value of a number field (a field that is absent holds its default, 0). */
export function pbNumber(buffer: Uint8Array, no: number): number {
  const found = pbFields(buffer).filter((f) => f.no === no && f.bytes === null);
  return found.length ? found[found.length - 1]!.value : 0;
}

/** The last value of a text field; an absent field is an empty text. */
export function pbText(buffer: Uint8Array, no: number): string {
  const found = pbFields(buffer).filter((f) => f.no === no && f.bytes !== null);
  return found.length ? utf8.decode(found[found.length - 1]!.bytes!) : "";
}
