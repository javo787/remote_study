import "server-only";
import { assertPermission, type SessionUser } from "@/server/auth";
import { getStore } from "@/server/db";
import type { CourseStatus, DeckRecord } from "@/server/db/schema";
import { ForbiddenError, NotFoundError } from "@/server/errors";
import { canManageInstructor, instructorScope } from "./_scope";

/** Pieces shared by the deck, study and progress parts of the flashcards DAL. */

/** Why a package from Anki could not be used, and what went wrong around the file storage; see anki.dal.ts. */
export type PackageErrorCode =
  | "noStorage"
  | "badType"
  | "fileTooBig"
  | "uploadMissing"
  | "storage"
  | "notAnki"
  | "unsupportedAnki"
  | "damagedAnki"
  | "ankiTooBig"
  | "ankiTooMany"
  | "emptyAnki";

/** A rule of the cards was broken; `code` is a key of the dictionary's `cards.errors`. */
export class CardsError extends Error {
  constructor(readonly code: "noCards" | "tooManyCards" | "emptyImport" | "wrongMode" | "locked" | "wrongUser" | "courseClosed" | PackageErrorCode) {
    super(code);
    this.name = "CardsError";
  }
}

export const isDuplicateKey = (error: unknown): boolean =>
  (error as { code?: number })?.code === 11000 || !!(error as { writeErrors?: Array<{ code?: number }> })?.writeErrors?.every((w) => w.code === 11000);

export const stateId = (studentId: string, cardId: string) => `${studentId}:${cardId}`;
export const dayId = (studentId: string, deckId: string, day: string) => `${studentId}:${deckId}:${day}`;

/**
 * The courses whose decks this person may manage: a teacher's own, a senior teacher's own and his team's, the ones a
 * mentor sits with, all for an admin. A course sent back to its teacher is still here: its decks must stay reachable.
 */
export async function managedCourses(user: SessionUser) {
  const { courses } = await getStore();
  const scope = user.role === "mentor" ? { mentorIds: user.id } : await instructorScope(user);
  return courses.find({ ...scope, status: { $ne: "archived" } }, { fields: ["id", "title", "status"], sort: { title: 1 } });
}

/** Whether a new deck, or a copy of one, may be put on the course: not when it was sent back to its teacher or put away. */
export const takesDecks = (course: { status: CourseStatus }) => course.status !== "rejected" && course.status !== "archived";

/** The courses a new deck or a copy may go to: the ones of `managedCourses` that take decks. */
export async function openCourses(user: SessionUser) {
  return (await managedCourses(user)).filter(takesDecks);
}

async function courseOf(user: SessionUser, courseId: string) {
  const { courses } = await getStore();
  const course = await courses.findOne({ id: courseId }, { fields: ["id", "title", "status", "instructorId", "mentorIds"] });
  if (!course) throw new NotFoundError();
  const mine = user.role === "mentor" ? !!course.mentorIds?.includes(user.id) : await canManageInstructor(user, course.instructorId);
  if (!mine) throw new ForbiddenError();
  return course;
}

/** A course of this person, for a deck that is already on it: whatever its status. */
export async function assertCourse(user: SessionUser, courseId: string): Promise<{ id: string; title: string }> {
  const { id, title } = await courseOf(user, courseId);
  return { id, title };
}

/** A course of this person that takes a new deck, or a copy of one. */
export async function assertOpenCourse(user: SessionUser, courseId: string): Promise<{ id: string; title: string }> {
  const course = await courseOf(user, courseId);
  if (!takesDecks(course)) throw new CardsError("courseClosed");
  return { id: course.id, title: course.title };
}

/** A deck the signed-in teacher, mentor or admin may work with; `cards:import` is for senior teachers and admins only. */
export async function ownDeck(deckId: string, permission: "cards:manage" | "cards:progress" | "cards:import") {
  const user = await assertPermission(permission);
  const { decks } = await getStore();
  const deck = (await decks.findOne({ id: deckId })) as DeckRecord | null;
  if (!deck) throw new NotFoundError();
  const course = await assertCourse(user, deck.courseId);
  return { user, deck, course };
}

export const iso = (at: Date | number) => new Date(+at).toISOString();
