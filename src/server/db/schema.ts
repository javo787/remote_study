import type { Role } from "@/types";

/**
 * Domain model. This file is the single place to translate into Prisma / Drizzle /
 * Mongoose later — the DAL (../dal) is the only code that touches these records.
 */

export type CourseStatus = "draft" | "pending" | "published" | "archived" | "rejected";
export type CourseFormat = "live" | "recorded";
export type CourseLevel = "beginner" | "intermediate" | "advanced";
export type CourseBadge = "bestseller" | "popular" | "new";
export type LessonKind = "video" | "reading" | "quiz" | "live";

export interface Category {
  id: string;
  name: string;
  icon: "briefcase" | "pen" | "chart" | "atom" | "pie" | "code" | "cloud";
}

export interface UserRecord {
  id: string;
  name: string;
  email: string;
  role: Role;
  passwordHash: string;
  phone?: string;
  country?: string;
  verified: boolean;
  status: "active" | "suspended";
  joinedAt: string;
  /** 0-359, drives the generated avatar colour */
  hue: number;
  /** Instructor-only profile fields */
  headline?: string;
  bio?: string;
  categoryId?: string;
  rating?: number;
  reviewsCount?: number;
}

export interface Lesson {
  id: string;
  title: string;
  durationMin: number;
  kind: LessonKind;
  preview?: boolean;
}

export interface Module {
  id: string;
  title: string;
  lessons: Lesson[];
}

export interface Course {
  id: string;
  title: string;
  summary: string;
  categoryId: string;
  format: CourseFormat;
  status: CourseStatus;
  level: CourseLevel;
  instructorId: string;
  price: number;
  compareAtPrice?: number;
  rating: number;
  reviewsCount: number;
  studentsCount: number;
  badge?: CourseBadge;
  hue: number;
  modules: Module[];
  createdAt: string;
  submittedAt?: string;
  rejectionReason?: string;
}

export interface Enrollment {
  id: string;
  courseId: string;
  studentId: string;
  lessonsDone: number;
  enrolledAt: string;
  completedAt?: string;
  lastLessonId?: string;
}

export interface LiveSession {
  id: string;
  courseId: string;
  title: string;
  startsAt: string;
  durationMin: number;
  room: string;
  status: "scheduled" | "live" | "ended" | "cancelled";
}

export interface Assignment {
  id: string;
  courseId: string;
  title: string;
  dueAt: string;
  maxScore: number;
  status: "open" | "closed";
}

export interface Submission {
  id: string;
  assignmentId: string;
  studentId: string;
  submittedAt: string;
  score?: number;
}

export interface Review {
  id: string;
  courseId: string;
  studentId: string;
  rating: number;
  title: string;
  text: string;
  status: "published" | "pending" | "hidden";
  createdAt: string;
}

export interface CertificateRecord {
  id: string;
  code: string;
  courseId: string;
  studentId: string;
  issuedAt: string;
  status: "issued" | "revoked";
}

export interface Transaction {
  id: string;
  studentId: string;
  courseId: string;
  amount: number;
  currency: "USD";
  status: "paid" | "pending" | "refunded" | "failed";
  method: "card" | "bank" | "wallet";
  createdAt: string;
}

export interface Payout {
  id: string;
  teacherId: string;
  amount: number;
  status: "paid" | "processing" | "scheduled";
  periodEnd: string;
}

export interface Message {
  id: string;
  fromId: string;
  text: string;
  sentAt: string;
  read: boolean;
}

export interface Conversation {
  id: string;
  studentId: string;
  teacherId: string;
  courseId: string;
  messages: Message[];
}

export interface LessonLogEntry {
  id: string;
  studentId: string;
  courseId: string;
  lessonId: string;
  title: string;
  /** ISO instant when the lesson was finished */
  at: string;
  durationMin: number;
}

export interface SavedCourse {
  studentId: string;
  courseId: string;
}

export interface Db {
  users: UserRecord[];
  categories: Category[];
  courses: Course[];
  enrollments: Enrollment[];
  sessions: LiveSession[];
  assignments: Assignment[];
  submissions: Submission[];
  reviews: Review[];
  certificates: CertificateRecord[];
  transactions: Transaction[];
  payouts: Payout[];
  conversations: Conversation[];
  saved: SavedCourse[];
  lessonLog: LessonLogEntry[];
}

export const lessonCount = (c: Pick<Course, "modules">) =>
  c.modules.reduce((n, m) => n + m.lessons.length, 0);

export const courseMinutes = (c: Pick<Course, "modules">) =>
  c.modules.reduce((n, m) => n + m.lessons.reduce((k, l) => k + l.durationMin, 0), 0);
