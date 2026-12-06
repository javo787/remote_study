import type { Locale, Role } from "@/types";

/**
 * Domain model. `Db` is the shape the demo seed generator produces; `Records` (below) is what is
 * persisted. The DAL (../dal) is the only code that touches the store.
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
  /** Local scrypt hash. Absent for accounts that sign in through Firebase. */
  passwordHash?: string;
  /** Firebase Auth uid — set the first time the account signs in through Firebase. */
  firebaseUid?: string;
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
  /** YouTube (unlisted) video id for `video` lessons. */
  youtubeId?: string;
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

/* -------------------------------------------------------------------------- */
/* Persisted shapes (what actually lives in MongoDB)                           */
/* -------------------------------------------------------------------------- */

/** Course + counters denormalised at write time so list queries can skip the heavy `modules` array. */
export type CourseRecord = Course & { lessonsCount: number; minutes: number };

/** Chat messages live in their own collection (an embedded array would grow without bound). */
export interface MessageRecord extends Message {
  conversationId: string;
}

/** Conversation header with denormalised preview fields (no embedded messages). */
export interface ConversationRecord {
  id: string;
  studentId: string;
  teacherId: string;
  courseId: string;
  lastText: string;
  lastAt: string;
}

/** `expireAt` feeds a TTL index so the activity log cleans itself up (Atlas M0 has only 512 MB). */
export type LessonLogRecord = LessonLogEntry & { expireAt: Date };

export interface SettingsRecord {
  /** Always "platform" — a single-document collection. */
  id: "platform";
  name: string;
  supportEmail: string;
  commission: number;
  defaultLocale: Locale;
}

/**
 * One row per browser tab per day: how long a person was actively using the portal, and where.
 * Written by the heartbeat route; seconds are measured by the server, never reported by the client.
 * `areas` / `courses` map a section ("dashboard/courses") or a course id to seconds. `expireAt` feeds a TTL index.
 */
export interface ActivityRecord {
  id: string;
  userId: string;
  role: Role;
  day: string;
  startedAt: string;
  lastSeenAt: string;
  seconds: number;
  areas: Record<string, number>;
  courses: Record<string, number>;
  device: "mobile" | "desktop";
  locale: Locale;
  expireAt: Date;
}

export type NotificationKind = "message" | "course-approved" | "course-rejected" | "session-new" | "assignment-new";

/**
 * In-app notification. Text is NOT stored: the UI renders `kind` + `params` in the viewer's language,
 * and `url` is a locale-less path ("/dashboard/messages"). `expireAt` feeds a TTL index.
 */
export interface NotificationRecord {
  id: string;
  userId: string;
  kind: NotificationKind;
  params: Record<string, string>;
  url: string;
  createdAt: string;
  read: boolean;
  expireAt: Date;
}

/** One FCM registration token per browser. `locale` lets the server word pushes in the user's language. */
export interface PushTokenRecord {
  id: string;
  userId: string;
  token: string;
  locale: Locale;
  createdAt: string;
  /** Refreshed on every registration; TTL removes tokens of browsers that never come back. */
  expireAt: Date;
}

/** Collection name → record type. The single source of truth for the data store. */
export interface Records {
  users: UserRecord;
  categories: Category;
  courses: CourseRecord;
  enrollments: Enrollment;
  sessions: LiveSession;
  assignments: Assignment;
  submissions: Submission;
  reviews: Review;
  certificates: CertificateRecord;
  transactions: Transaction;
  payouts: Payout;
  conversations: ConversationRecord;
  messages: MessageRecord;
  saved: SavedCourse;
  lessonLog: LessonLogRecord;
  settings: SettingsRecord;
  notifications: NotificationRecord;
  pushTokens: PushTokenRecord;
  activity: ActivityRecord;
}

export const lessonCount = (c: Pick<Course, "modules">) =>
  c.modules.reduce((n, m) => n + m.lessons.length, 0);

export const courseMinutes = (c: Pick<Course, "modules">) =>
  c.modules.reduce((n, m) => n + m.lessons.reduce((k, l) => k + l.durationMin, 0), 0);
