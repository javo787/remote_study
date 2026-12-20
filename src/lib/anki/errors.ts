/** Why a file could not be read as an Anki package. The screen turns each into a sentence a teacher can act on. */
export type AnkiErrorCode =
  /** Not a zip, or a zip with no Anki collection inside. */
  | "notPackage"
  /** A valid file this reader does not handle: encrypted, a compression it lacks, a database from the far future. */
  | "unsupported"
  /** Bigger than what a server of this size may open. */
  | "tooBig"
  /** Cut short or corrupt. */
  | "damaged";

export class AnkiError extends Error {
  constructor(
    readonly code: AnkiErrorCode,
    detail?: string,
  ) {
    super(detail ? `${code}: ${detail}` : code);
    this.name = "AnkiError";
  }
}
