import "server-only";

export class UnauthorizedError extends Error {
  constructor(message = "You need to sign in.") {
    super(message);
    this.name = "UnauthorizedError";
  }
}

export class ForbiddenError extends Error {
  constructor(message = "You do not have access to this resource.") {
    super(message);
    this.name = "ForbiddenError";
  }
}

export class NotFoundError extends Error {
  constructor(message = "Not found.") {
    super(message);
    this.name = "NotFoundError";
  }
}

/** A refusal with a reason the screen can explain (the broadcast button, the mentor card). */
export class BroadcastError extends Error {
  constructor(public readonly code: "tooEarly" | "tooLate" | "noLink" | "cancelled" | "invalidLink" | "mentorNotFound") {
    super(code);
    this.name = "BroadcastError";
  }
}

/** A refusal in the senior teacher's area with a reason the screen can explain. */
export class TeamError extends Error {
  constructor(public readonly code: "memberNotFound" | "inAnotherTeam" | "notInTeam" | "sourceNotFound") {
    super(code);
    this.name = "TeamError";
  }
}

/** A library upload or change that was refused; `code` is a key of the dictionary's `library.errors`. */
export class LibraryError extends Error {
  constructor(public readonly code: "noStorage" | "badType" | "tooBig" | "full" | "noCourse" | "uploadMissing" | "badContent" | "storage") {
    super(code);
    this.name = "LibraryError";
  }
}
