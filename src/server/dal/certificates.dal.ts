import "server-only";
import { assertPermission, getCurrentUser } from "@/server/auth";
import { getStore } from "@/server/db";
import type { CertificateRecord } from "@/server/db/schema";
import { ForbiddenError, NotFoundError } from "@/server/errors";
import { loadUsers, toPerson, progressOf, type PersonDto } from "./dto";

export interface CertificateDto {
  id: string;
  code: string;
  status: "issued" | "revoked";
  issuedAt: string;
  course: { id: string; title: string; hours: number };
  student: PersonDto;
  instructor: PersonDto;
}

/** Certificate rows → DTOs; courses and people are resolved with one `$in` query each. */
async function toDtos(recs: CertificateRecord[]): Promise<CertificateDto[]> {
  if (!recs.length) return [];
  const { courses } = await getStore();
  const docs = await courses.find({ id: { $in: [...new Set(recs.map((r) => r.courseId))] } }, { fields: ["id", "title", "instructorId", "minutes"] });
  const byId = new Map(docs.map((c) => [c.id, c]));
  const people = await loadUsers([...recs.map((r) => r.studentId), ...docs.map((c) => c.instructorId)]);
  return recs.flatMap((r) => {
    const course = byId.get(r.courseId);
    const student = people.get(r.studentId);
    const instructor = course && people.get(course.instructorId);
    if (!course || !student || !instructor) return [];
    return [{
      id: r.id,
      code: r.code,
      status: r.status,
      issuedAt: r.issuedAt,
      course: { id: course.id, title: course.title, hours: Math.max(1, Math.round(course.minutes / 60)) },
      student: toPerson(student),
      instructor: toPerson(instructor),
    }];
  });
}

export async function listMyCertificates(): Promise<CertificateDto[]> {
  const user = await assertPermission("certificate:view-own");
  const { certificates } = await getStore();
  return toDtos(await certificates.find({ studentId: user.id, status: "issued" }, { sort: { issuedAt: -1 } }));
}

export async function listCertificatesInProgress() {
  const user = await assertPermission("certificate:view-own");
  const { enrollments, courses } = await getStore();
  const open = await enrollments.find({ studentId: user.id, completedAt: { $exists: false } }, { fields: ["courseId", "lessonsDone"] });
  if (!open.length) return [];
  const docs = await courses.find({ id: { $in: open.map((e) => e.courseId) } }, { fields: ["id", "title", "lessonsCount"] });
  const byId = new Map(docs.map((c) => [c.id, c]));
  return open
    .flatMap((e) => {
      const c = byId.get(e.courseId);
      return c ? [{ courseId: c.id, title: c.title, progress: progressOf(e.lessonsDone, c.lessonsCount) }] : [];
    })
    .sort((a, b) => b.progress - a.progress);
}

export async function listAllCertificates(): Promise<CertificateDto[]> {
  await assertPermission("certificate:issue");
  const { certificates } = await getStore();
  return toDtos(await certificates.find({}, { sort: { issuedAt: -1 } }));
}

export async function setCertificateStatus(id: string, status: "issued" | "revoked") {
  await assertPermission(status === "revoked" ? "certificate:revoke" : "certificate:issue");
  const { certificates } = await getStore();
  if (!(await certificates.update({ id }, { $set: { status } }))) throw new NotFoundError();
}

/** Owner or admin only. Revoked certificates are not downloadable by the owner. */
export async function getCertificateForDownload(id: string): Promise<CertificateDto> {
  const user = await getCurrentUser();
  if (!user) throw new ForbiddenError();
  const { certificates } = await getStore();
  const rec = await certificates.findOne({ id });
  if (!rec) throw new NotFoundError();
  const isOwner = rec.studentId === user.id;
  if (!isOwner && user.role !== "admin") throw new ForbiddenError();
  if (rec.status === "revoked" && user.role !== "admin") throw new ForbiddenError();
  const [dto] = await toDtos([rec]);
  if (!dto) throw new NotFoundError();
  return dto;
}
