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

/** A refusal while marking attendance, with a reason the screen can explain. */
export class AttendanceError extends Error {
  constructor(public readonly code: "tooEarly" | "closed" | "cancelled" | "notEnrolled" | "tooMany" | "invalid") {
    super(code);
    this.name = "AttendanceError";
  }
}

/** A refusal while opening or closing the check of a lesson, with a reason the screen can explain. */
export class CheckError extends Error {
  constructor(public readonly code: "noCheck" | "tooEarly" | "closed" | "cancelled") {
    super(code);
    this.name = "CheckError";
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

/** A refusal while applying to teach, or while an admin decides an application. */
export class ApplicationError extends Error {
  constructor(public readonly code: "alreadyPending" | "tooSoon" | "notStudent" | "notFound") {
    super(code);
    this.name = "ApplicationError";
  }
}

/** A refusal in the homework flow with a reason the screen can explain. */
export class HomeworkError extends Error {
  constructor(public readonly code: "closed" | "graded" | "empty" | "invalidLink" | "badScore" | "notSubmitted" | "noFeedback" | "tooManyImages" | "invalidImage") {
    super(code);
    this.name = "HomeworkError";
  }
}

/** A refusal in the hub screens with a reason the page can explain. */
export class HubError extends Error {
  constructor(public readonly code: "notFound" | "nameTaken" | "notMentor" | "archived") {
    super(code);
    this.name = "HubError";
  }
}

/** A refusal while finishing a lesson. */
export class ProgressError extends Error {
  constructor(public readonly code: "tooFast") {
    super(code);
    this.name = "ProgressError";
  }
}
