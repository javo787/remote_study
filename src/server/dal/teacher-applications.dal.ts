import "server-only";
import { assertPermission, getCurrentUser } from "@/server/auth";
import { invalidate } from "@/server/cache";
import { getStore } from "@/server/db";
import { patch } from "@/server/db/types";
import { ApplicationError, UnauthorizedError } from "@/server/errors";
import { notifyUsers } from "@/server/notify";

/**
 * Nobody becomes a teacher by ticking a box. Udemy checks a teacher's identity before the first course goes live,
 * Coursera and edX take teachers only through a partner institution; here the person applies from a student account
 * and an admin decides. Course approval stays a second, separate gate.
 */
export const REAPPLY_DAYS = 7;
const DAY_MS = 86_400_000;

export type MyApplication =
  | { status: "none" }
  | { status: "pending"; submittedAt: string }
  | { status: "rejected"; note?: string; decidedAt: string; /** ISO instant after which a new application is accepted */ canReapplyAt: string };

export interface ApplicationRow {
  userId: string;
  name: string;
  email: string;
  phone?: string;
  hue: number;
  joinedAt: string;
  about: string;
  contact: string;
  submittedAt: string;
}

const reapplyAt = (decidedAt: string) => new Date(Date.parse(decidedAt) + REAPPLY_DAYS * DAY_MS).toISOString();

async function currentStudent() {
  const user = await getCurrentUser();
  if (!user) throw new UnauthorizedError();
  if (user.role !== "student") throw new ApplicationError("notStudent");
  return user;
}

export async function getMyApplication(): Promise<MyApplication> {
  const user = await currentStudent();
  const { users } = await getStore();
  const app = (await users.findOne({ id: user.id }, { fields: ["teacherApplication"] }))?.teacherApplication;
  if (!app) return { status: "none" };
  if (app.status === "pending") return { status: "pending", submittedAt: app.submittedAt };
  const decidedAt = app.decidedAt ?? app.submittedAt;
  return { status: "rejected", note: app.note, decidedAt, canReapplyAt: reapplyAt(decidedAt) };
}

export async function applyToTeach(input: { about: string; contact: string }, now = Date.now()): Promise<void> {
  const user = await currentStudent();
  const { users } = await getStore();
  const app = (await users.findOne({ id: user.id }, { fields: ["teacherApplication"] }))?.teacherApplication;
  if (app?.status === "pending") throw new ApplicationError("alreadyPending");
  if (app?.status === "rejected" && now < Date.parse(reapplyAt(app.decidedAt ?? app.submittedAt))) throw new ApplicationError("tooSoon");
  await users.update(
    { id: user.id },
    patch({ teacherApplication: { status: "pending", about: input.about.trim(), contact: input.contact.trim(), submittedAt: new Date(now).toISOString() } }),
  );
}

/** Applications waiting for a decision, oldest first. */
export async function listApplications(): Promise<ApplicationRow[]> {
  await assertPermission("user:manage");
  const { users } = await getStore();
  const rows = await users.find({ role: "student", "teacherApplication.status": "pending" }, { fields: ["id", "name", "email", "phone", "hue", "joinedAt", "teacherApplication"] });
  return rows
    .flatMap((u) => (u.teacherApplication ? [{ userId: u.id, name: u.name, email: u.email, phone: u.phone, hue: u.hue, joinedAt: u.joinedAt, about: u.teacherApplication.about, contact: u.teacherApplication.contact, submittedAt: u.teacherApplication.submittedAt }] : []))
    .sort((a, b) => a.submittedAt.localeCompare(b.submittedAt));
}

export async function countApplications(): Promise<number> {
  await assertPermission("user:manage");
  const { users } = await getStore();
  return users.count({ role: "student", "teacherApplication.status": "pending" });
}

/** Approve: the student becomes a teacher. Reject: the reason is kept for the applicant, who may apply again later. */
export async function decideApplication(userId: string, decision: "approve" | "reject", note?: string, now = Date.now()): Promise<void> {
  await assertPermission("user:manage");
  const { users } = await getStore();
  const person = await users.findOne({ id: userId }, { fields: ["id", "role", "status", "teacherApplication"] });
  if (!person || person.role !== "student" || person.teacherApplication?.status !== "pending") throw new ApplicationError("notFound");
  const decidedAt = new Date(now).toISOString();
  if (decision === "approve") {
    if (person.status !== "active") throw new ApplicationError("notFound");
    await users.update({ id: userId }, patch({ role: "teacher", teacherApplication: undefined }));
    await invalidate("public:"); // the public teachers list and its counter
    notifyUsers([userId], { kind: "teacher-approved", url: "/teacher" });
  } else {
    await users.update({ id: userId }, patch({ teacherApplication: { ...person.teacherApplication, status: "rejected", decidedAt, note: note?.trim().slice(0, 500) || undefined } }));
    notifyUsers([userId], { kind: "teacher-rejected", url: "/dashboard/teach" });
  }
}
