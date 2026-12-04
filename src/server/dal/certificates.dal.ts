import "server-only";
import { assertPermission, getCurrentUser } from "@/server/auth";
import { db } from "@/server/db";
import { ForbiddenError, NotFoundError } from "@/server/errors";
import { lessonCount } from "@/server/db/schema";
import { toPerson, userById, progressOf, type PersonDto } from "./dto";

export interface CertificateDto {
  id: string;
  code: string;
  status: "issued" | "revoked";
  issuedAt: string;
  course: { id: string; title: string; hours: number };
  student: PersonDto;
  instructor: PersonDto;
}

function toDto(c: (typeof db.certificates)[number]): CertificateDto {
  const course = db.courses.find((x) => x.id === c.courseId)!;
  const minutes = course.modules.reduce((n, m) => n + m.lessons.reduce((k, l) => k + l.durationMin, 0), 0);
  return {
    id: c.id,
    code: c.code,
    status: c.status,
    issuedAt: c.issuedAt,
    course: { id: course.id, title: course.title, hours: Math.max(1, Math.round(minutes / 60)) },
    student: toPerson(userById(c.studentId)),
    instructor: toPerson(userById(course.instructorId)),
  };
}

export async function listMyCertificates(): Promise<CertificateDto[]> {
  const user = await assertPermission("certificate:view-own");
  return db.certificates
    .filter((c) => c.studentId === user.id && c.status === "issued")
    .sort((a, b) => b.issuedAt.localeCompare(a.issuedAt))
    .map(toDto);
}

export async function listCertificatesInProgress() {
  const user = await assertPermission("certificate:view-own");
  return db.enrollments
    .filter((e) => e.studentId === user.id && !e.completedAt)
    .map((e) => {
      const c = db.courses.find((x) => x.id === e.courseId)!;
      return { courseId: c.id, title: c.title, progress: progressOf(e.lessonsDone, lessonCount(c)) };
    })
    .sort((a, b) => b.progress - a.progress);
}

export async function listAllCertificates(): Promise<CertificateDto[]> {
  await assertPermission("certificate:issue");
  return db.certificates.map(toDto).sort((a, b) => b.issuedAt.localeCompare(a.issuedAt));
}

export async function setCertificateStatus(id: string, status: "issued" | "revoked") {
  await assertPermission(status === "revoked" ? "certificate:revoke" : "certificate:issue");
  const c = db.certificates.find((x) => x.id === id);
  if (!c) throw new NotFoundError();
  c.status = status;
}

/** Owner or admin only. Revoked certificates are not downloadable by the owner. */
export async function getCertificateForDownload(id: string): Promise<CertificateDto> {
  const user = await getCurrentUser();
  if (!user) throw new ForbiddenError();
  const rec = db.certificates.find((c) => c.id === id);
  if (!rec) throw new NotFoundError();
  const isOwner = rec.studentId === user.id;
  if (!isOwner && user.role !== "admin") throw new ForbiddenError();
  if (rec.status === "revoked" && user.role !== "admin") throw new ForbiddenError();
  return toDto(rec);
}
