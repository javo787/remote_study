import "server-only";
import { MAX_WORK_PHOTOS } from "@/lib/media";
import { parseWorkLink } from "@/lib/safe-link";
import { assertPermission } from "@/server/auth";
import { getStore, newId, patch } from "@/server/db";
import { submissionState, type Assignment, type Submission } from "@/server/db/schema";
import { ForbiddenError, HomeworkError, NotFoundError } from "@/server/errors";
import { workPhotoUrl } from "@/server/cloudinary";
import { notifyUsers } from "@/server/notify";
import type { SessionUser } from "@/server/auth";
import { canManageInstructor } from "./_scope";
import { myCourseDocs, myEnrollments } from "./_mine";
import { loadUsers } from "./dto";

/**
 * Homework follows the Google Classroom routine: a student turns work in (late work is flagged automatically, never
 * refused while the assignment is open), the teacher grades it or returns it for a redo with a comment, and the student
 * sees the grade and the comment. A graded piece is final for the student; the teacher may regrade.
 */
export const ANSWER_MAX = 5000;
export const FEEDBACK_MAX = 1000;

/** `assigned`: not handed in yet, still time. `missing`: not handed in and the deadline has passed. */
export type WorkStatus = "assigned" | "missing" | "submitted" | "graded" | "returned";

export function workStatus(a: Pick<Assignment, "dueAt">, sub: Pick<Submission, "state" | "score"> | undefined, now = Date.now()): WorkStatus {
  if (sub) return submissionState(sub);
  return Date.parse(a.dueAt) < now ? "missing" : "assigned";
}

/* -------------------------------------------------------------------------- */
/* Student                                                                     */
/* -------------------------------------------------------------------------- */

export interface MyAssignmentDto {
  id: string;
  title: string;
  courseId: string;
  courseTitle: string;
  dueAt: string;
  maxScore: number;
  /** The teacher has closed it: nothing more can be handed in. */
  closed: boolean;
  status: WorkStatus;
  late: boolean;
  score?: number;
  submittedAt?: string;
}

export interface MyAssignmentDetail extends MyAssignmentDto {
  answer?: string;
  link?: string;
  images: string[];
  feedback?: string;
  canSubmit: boolean;
}

async function currentStudent() {
  const user = await assertPermission("calendar:view");
  if (user.role !== "student") throw new ForbiddenError();
  return user;
}

function toDto(a: Assignment, courseTitle: string, sub: Submission | undefined, now: number): MyAssignmentDto {
  return {
    id: a.id,
    title: a.title,
    courseId: a.courseId,
    courseTitle,
    dueAt: a.dueAt,
    maxScore: a.maxScore,
    closed: a.status === "closed",
    status: workStatus(a, sub, now),
    late: sub?.late === true,
    ...(sub && submissionState(sub) === "graded" && sub.score !== undefined ? { score: sub.score } : {}),
    ...(sub ? { submittedAt: sub.submittedAt } : {}),
  };
}

export async function listMyAssignments(now = Date.now()): Promise<MyAssignmentDto[]> {
  const user = await currentStudent();
  const { assignments, submissions } = await getStore();
  const courseIds = (await myEnrollments(user.id)).map((e) => e.courseId);
  if (!courseIds.length) return [];
  const [rows, docs] = await Promise.all([assignments.find({ courseId: { $in: courseIds } }), myCourseDocs(user.id)]);
  if (!rows.length) return [];
  const subs = await submissions.find({ studentId: user.id, assignmentId: { $in: rows.map((a) => a.id) } });
  const subOf = new Map(subs.map((s) => [s.assignmentId, s]));
  const titleOf = new Map(docs.map((c) => [c.id, c.title]));
  const dtos = rows.map((a) => toDto(a, titleOf.get(a.courseId) ?? "", subOf.get(a.id), now));
  // What needs the student first: not handed in or sent back, then handed in, then done; nearest deadline first.
  const rank: Record<WorkStatus, number> = { returned: 0, missing: 1, assigned: 1, submitted: 2, graded: 3 };
  return dtos.sort((x, y) => rank[x.status] - rank[y.status] || x.dueAt.localeCompare(y.dueAt));
}

export async function getMyAssignment(assignmentId: string, now = Date.now()): Promise<MyAssignmentDetail> {
  const user = await currentStudent();
  const { assignments, enrollments, submissions, courses } = await getStore();
  const a = await assignments.findOne({ id: assignmentId });
  if (!a) throw new NotFoundError();
  if (!(await enrollments.count({ studentId: user.id, courseId: a.courseId }))) throw new NotFoundError();
  const [sub, course] = await Promise.all([submissions.findOne({ assignmentId, studentId: user.id }), courses.findOne({ id: a.courseId }, { fields: ["title"] })]);
  const dto = toDto(a, course?.title ?? "", sub ?? undefined, now);
  return {
    ...dto,
    answer: sub?.answer,
    link: sub?.link,
    images: sub?.images ?? [],
    feedback: sub?.feedback,
    canSubmit: !dto.closed && dto.status !== "graded",
  };
}

/** Every assignment with what the student handed in: what the mobile app keeps to show without a connection. */
export async function listMyAssignmentDetails(now = Date.now()): Promise<MyAssignmentDetail[]> {
  const list = await listMyAssignments(now);
  if (!list.length) return [];
  const user = await currentStudent();
  const { submissions } = await getStore();
  const subs = await submissions.find({ studentId: user.id, assignmentId: { $in: list.map((a) => a.id) } });
  const subOf = new Map(subs.map((s) => [s.assignmentId, s]));
  return list.map((dto) => {
    const sub = subOf.get(dto.id);
    return { ...dto, answer: sub?.answer, link: sub?.link, images: sub?.images ?? [], feedback: sub?.feedback, canSubmit: !dto.closed && dto.status !== "graded" };
  });
}

/** Turns work in, or replaces what was turned in (until it is graded). The deadline only decides the "late" flag. */
export async function submitWork(assignmentId: string, input: { answer?: string; link?: string; images?: string[] }, now = Date.now()): Promise<void> {
  const user = await currentStudent();
  const { assignments, enrollments, submissions } = await getStore();
  const a = await assignments.findOne({ id: assignmentId });
  if (!a) throw new NotFoundError();
  if (!(await enrollments.count({ studentId: user.id, courseId: a.courseId }))) throw new ForbiddenError();
  if (a.status === "closed") throw new HomeworkError("closed");

  const existing = await submissions.findOne({ assignmentId, studentId: user.id });
  if (existing && submissionState(existing) === "graded") throw new HomeworkError("graded");

  const answer = (input.answer ?? "").trim().slice(0, ANSWER_MAX);
  const rawLink = (input.link ?? "").trim();
  const wanted = [...new Set(input.images ?? [])];
  if (wanted.length > MAX_WORK_PHOTOS) throw new HomeworkError("tooManyImages");
  // A photo must be a file this very student uploaded for their work: anything else is refused, not trimmed away.
  const images = wanted.map((u) => workPhotoUrl(user.id, u));
  if (images.some((u) => !u)) throw new HomeworkError("invalidImage");
  if (!answer && !rawLink && !images.length) throw new HomeworkError("empty");
  const link = rawLink ? parseWorkLink(rawLink) : null;
  if (rawLink && !link) throw new HomeworkError("invalidLink");

  const fields = {
    submittedAt: new Date(now).toISOString(),
    late: now > Date.parse(a.dueAt),
    state: "submitted" as const,
    answer: answer || undefined,
    link: link ?? undefined,
    images: images.length ? (images as string[]) : undefined,
    score: undefined,
    gradedAt: undefined,
  };
  if (existing) {
    await submissions.update({ id: existing.id }, patch(fields));
    return;
  }
  const { score: _s, gradedAt: _g, answer: _a, link: _l, images: _i, ...base } = fields;
  await submissions.insert({ id: newId("sub"), assignmentId, studentId: user.id, ...base, ...(answer ? { answer } : {}), ...(link ? { link } : {}), ...(images.length ? { images: images as string[] } : {}) });
}

/* -------------------------------------------------------------------------- */
/* Teacher                                                                     */
/* -------------------------------------------------------------------------- */

export interface WorkRow {
  studentId: string;
  name: string;
  hue: number;
  status: WorkStatus;
  late: boolean;
  submittedAt?: string;
  answer?: string;
  link?: string;
  images: string[];
  score?: number;
  feedback?: string;
}

export interface AssignmentReview {
  id: string;
  title: string;
  courseId: string;
  courseTitle: string;
  dueAt: string;
  maxScore: number;
  closed: boolean;
  rows: WorkRow[];
}

async function manageableAssignment(user: SessionUser, assignmentId: string) {
  const { assignments, courses } = await getStore();
  const a = await assignments.findOne({ id: assignmentId });
  if (!a) throw new NotFoundError();
  const course = await courses.findOne({ id: a.courseId }, { fields: ["id", "title", "instructorId"] });
  if (!course) throw new NotFoundError();
  if (!(await canManageInstructor(user, course.instructorId))) throw new ForbiddenError();
  return { a, course };
}

/** Everyone enrolled in the course, with what they handed in. Students are shown by name only, never by e-mail. */
export async function getAssignmentReview(assignmentId: string, now = Date.now()): Promise<AssignmentReview> {
  const user = await assertPermission("assignment:manage");
  const { a, course } = await manageableAssignment(user, assignmentId);
  const { enrollments, submissions } = await getStore();
  const [enrolled, subs] = await Promise.all([enrollments.find({ courseId: a.courseId }, { fields: ["studentId"] }), submissions.find({ assignmentId })]);
  const people = await loadUsers([...new Set([...enrolled.map((e) => e.studentId), ...subs.map((s) => s.studentId)])]);
  const subOf = new Map(subs.map((s) => [s.studentId, s]));
  const rank: Record<WorkStatus, number> = { submitted: 0, missing: 1, assigned: 2, returned: 3, graded: 4 };
  const rows = [...people.values()]
    .map((p): WorkRow => {
      const s = subOf.get(p.id);
      const status = workStatus(a, s, now);
      return {
        studentId: p.id,
        name: p.name,
        hue: p.hue,
        status,
        late: s?.late === true,
        submittedAt: s?.submittedAt,
        answer: s?.answer,
        link: s?.link,
        images: s?.images ?? [],
        score: status === "graded" ? s?.score : undefined,
        feedback: s?.feedback,
      };
    })
    .sort((x, y) => rank[x.status] - rank[y.status] || x.name.localeCompare(y.name));
  return { id: a.id, title: a.title, courseId: a.courseId, courseTitle: course.title, dueAt: a.dueAt, maxScore: a.maxScore, closed: a.status === "closed", rows };
}

/** Grades handed-in work and returns it to the student with the comment. Regrading a graded piece is allowed. */
export async function gradeSubmission(assignmentId: string, studentId: string, score: number, feedback?: string, now = Date.now()): Promise<void> {
  const user = await assertPermission("assignment:manage");
  const { a } = await manageableAssignment(user, assignmentId);
  const { submissions } = await getStore();
  const sub = await submissions.findOne({ assignmentId, studentId });
  if (!sub || submissionState(sub) === "returned") throw new HomeworkError("notSubmitted");
  if (!Number.isInteger(score) || score < 0 || score > a.maxScore) throw new HomeworkError("badScore");
  const text = feedback?.trim().slice(0, FEEDBACK_MAX);
  await submissions.update({ id: sub.id }, patch({ state: "graded", score, feedback: text || undefined, gradedAt: new Date(now).toISOString() }));
  notifyUsers([studentId], { kind: "work-graded", params: { title: a.title, score: String(score), max: String(a.maxScore) }, url: `/dashboard/assignments/${a.id}` });
}

/** Sends the work back for a redo. The comment says what to fix, so it is required. */
export async function returnSubmission(assignmentId: string, studentId: string, feedback: string, now = Date.now()): Promise<void> {
  const user = await assertPermission("assignment:manage");
  const { a } = await manageableAssignment(user, assignmentId);
  const { submissions } = await getStore();
  const sub = await submissions.findOne({ assignmentId, studentId });
  if (!sub) throw new HomeworkError("notSubmitted");
  const text = feedback.trim().slice(0, FEEDBACK_MAX);
  if (text.length < 3) throw new HomeworkError("noFeedback");
  await submissions.update({ id: sub.id }, patch({ state: "returned", feedback: text, score: undefined, gradedAt: new Date(now).toISOString() }));
  notifyUsers([studentId], { kind: "work-returned", params: { title: a.title }, url: `/dashboard/assignments/${a.id}` });
}
