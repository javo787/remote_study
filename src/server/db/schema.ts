import type { AttemptItem, OpenGrade, TestQuestion } from "@/lib/exam/engine";
import type { MaterialKind } from "@/lib/library";
import type { AnswerMode, CardMemory, Rating, StateCode } from "@/lib/srs/types";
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
  icon: "briefcase" | "pen" | "chart" | "atom" | "pie" | "code" | "cloud" | "graduation" | "languages" | "calculator";
}

export interface UserRecord {
  /** Parents who asked for WhatsApp messages. */
  guardians?: Array<{ phone: string; linkedAt: string }>;
  /** Sunday of the last weekly summary sent to the parents. */
  guardianWeek?: string;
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
  /** Cloudinary photo URL. */
  avatar?: string;
  bio?: string;
  /** Teacher's short intro video: a YouTube id. */
  introVideo?: string;
  experienceYears?: number;
  /** Languages the teacher teaches in (tg, ru, en, uz). */
  languages?: string[];
  categoryId?: string;
  rating?: number;
  reviewsCount?: number;
  /** Team member (role "teacher" or "mentor"): the senior teacher who manages this person. */
  leadId?: string;
  /** Senior teacher only: appear in the public "our teachers" list. Teachers are always listed. */
  showInDirectory?: boolean;
  /** Mentor only: the hub room this person sits in. Set by an admin. */
  hubId?: string;
  /** A student's request to become a teacher. Removed when it is approved; kept (as "rejected") with the reason otherwise. */
  teacherApplication?: TeacherApplication;
}

/** Nobody becomes a teacher by ticking a box: they apply, and an admin decides (identity is checked before anything is taught). */
export interface TeacherApplication {
  status: "pending" | "rejected";
  /** What the person teaches and the experience behind it. */
  about: string;
  /** Phone or Telegram the admin can reach them on. */
  contact: string;
  submittedAt: string;
  decidedAt?: string;
  /** Why it was rejected, shown to the applicant. */
  note?: string;
}

export interface Lesson {
  id: string;
  title: string;
  durationMin: number;
  kind: LessonKind;
  preview?: boolean;
  /** `video` lessons: a YouTube (unlisted) id, or the URL of a file uploaded to Cloudinary. */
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
  /** Cloudinary cover URL; the generated art is shown without it. */
  cover?: string;
  modules: Module[];
  createdAt: string;
  submittedAt?: string;
  rejectionReason?: string;
  /** Mentors (role "mentor") who sit with the class and start its live lessons. Never sent to the public site. */
  mentorIds?: string[];
  /** The hub room this group studies in. Set by an admin; courses nobody put in a room have none. */
  hubId?: string;
  /**
   * A group created by a senior teacher from another course's programme (`resaleOf` = that course, `resellerId` = the
   * senior teacher). It is joined by code only: it never appears in the public catalogue.
   */
  resaleOf?: string;
  resellerId?: string;
}

export interface Enrollment {
  id: string;
  courseId: string;
  studentId: string;
  lessonsDone: number;
  enrolledAt: string;
  completedAt?: string;
  lastLessonId?: string;
  /** When the "you have not studied for a few days" nudge went out, so it is not repeated every hour. */
  nudgedAt?: string;
}

export interface LiveSession {
  id: string;
  courseId: string;
  title: string;
  startsAt: string;
  durationMin: number;
  room: string;
  status: "scheduled" | "live" | "ended" | "cancelled";
  /** Google Meet or Zoom address, checked by `parseMeetingUrl`. Visible to the teacher and mentors only, never to students. */
  meetingUrl?: string;
  /** First time a mentor (or the teacher) opened the broadcast, and who. */
  startedAt?: string;
  startedBy?: string;
  /** Set when the "class starts soon" reminder went out, so the scheduler never sends it twice. */
  reminderSentAt?: string;
}

/**
 * Moodle's four marks. Present and late were in the room; excused was not, but is not held against the student
 * (an illness is not a skipped lesson); absent is a skipped lesson.
 */
export type AttendanceStatus = "present" | "late" | "excused" | "absent";

/** A hub: one room with a screen, a camera and a mentor, where a group studies. The unit the owner compares results by. */
export interface HubRecord {
  id: string;
  name: string;
  city: string;
  status: "active" | "archived";
  createdAt: string;
}

/** One line of the class register: was this student in the room for this lesson. No line = not marked yet. */
export interface AttendanceRecord {
  guardianNotifiedAt?: string;
  id: string;
  sessionId: string;
  courseId: string;
  studentId: string;
  status: AttendanceStatus;
  /** What the mentor saw ("on the phone", "doctor's note"). Visible to the mentor, the teacher and the admin, never to the student. */
  remark?: string;
  /** Who marked it (the mentor in the room, or the teacher) and when it was last changed. */
  markedBy: string;
  markedAt: string;
}

export interface Assignment {
  id: string;
  courseId: string;
  title: string;
  dueAt: string;
  maxScore: number;
  status: "open" | "closed";
  /** Set when the "due soon" reminder went out (or was not needed because the deadline is already close). */
  reminderSentAt?: string;
}

/**
 * One student's work on one assignment. `state` follows the classroom routine: "submitted" waits for the teacher,
 * "graded" is final, "returned" asks the student to redo it. Rows written before `state` existed are read by
 * `submissionState` (a score means graded).
 */
export interface Submission {
  id: string;
  assignmentId: string;
  studentId: string;
  submittedAt: string;
  score?: number;
  /** Written answer. */
  answer?: string;
  /** Optional https link to the work (a document, photos of the notebook). */
  link?: string;
  /** Photos of the notebook, uploaded straight to Cloudinary from the student's phone (delivery URLs, at most five). */
  images?: string[];
  /** Handed in after the deadline. Fixed when the work is handed in. */
  late?: boolean;
  state?: "submitted" | "graded" | "returned";
  feedback?: string;
  gradedAt?: string;
}

export const submissionState = (s: Pick<Submission, "state" | "score">): "submitted" | "graded" | "returned" => s.state ?? (s.score !== undefined ? "graded" : "submitted");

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
  /** Tajik somoni. Older records may still say "USD"; nothing reads this field. */
  currency: "TJS";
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
  /** Money on the platform (prices, finance, revenue) is off until an admin turns it on. Missing = off. */
  paymentsEnabled?: boolean;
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

export type NotificationKind =
  | "message"
  | "course-approved"
  | "course-rejected"
  | "session-new"
  | "session-cancelled"
  | "session-reminder"
  | "assignment-new"
  | "assignment-due"
  | "test-new"
  | "student-joined"
  | "attendance-absent"
  | "mentor-assigned"
  | "class-absences"
  | "nudge-idle"
  | "teacher-approved"
  | "teacher-rejected"
  | "work-graded"
  | "work-returned"
  | "material-new"
  | "deck-new"
  | "cards-remind";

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

export type TestStatus = "draft" | "published" | "closed";
/** When a student may see the right answers: never, as soon as they finish, or once the test is closed for everyone. */
export type AnswerVisibility = "never" | "submit" | "closed";

export interface TestRecord {
  id: string;
  courseId: string;
  title: string;
  status: TestStatus;
  timeLimitMin: number;
  passingPercent?: number;
  /**
   * Mastery: a student who is below the pass mark may try again (see canRetake), with a fresh random draw of questions
   * when `questionsPerAttempt` is set. Only with a pass mark; absent or false = one attempt.
   */
  retakes?: boolean;
  /** Attempts in all, the first one included; absent = until the pass mark is reached. Only with `retakes`. */
  maxAttempts?: number;
  /** Each student gets this many random questions; absent = all of them. */
  questionsPerAttempt?: number;
  shuffleQuestions: boolean;
  shuffleOptions: boolean;
  showAnswers: AnswerVisibility;
  proctored: boolean;
  maxViolations: number;
  /**
   * Set when this test is the short check after one live lesson. A lesson has at most one (unique), the check belongs to
   * the lesson's course for good, and the lesson's screen, the calendar and the progress tables read it through this key.
   */
  sessionId?: string;
  /** What the teacher typed or uploaded; the editor shows it again. */
  source: string;
  /** Parsed from `source`. Holds the right answers: never send it to a student. */
  questions: TestQuestion[];
  questionCount: number;
  createdAt: string;
  updatedAt: string;
  publishedAt?: string;
}

/** One per attempt: a student has several only on a test that allows retakes. Results are kept (no TTL): they are the student's progress history. */
export interface AttemptRecord {
  id: string;
  testId: string;
  courseId: string;
  /**
   * Set when the attempt is on the check of a live lesson (copied from the test, which never changes its lesson), so that
   * the streak and a student's own line of checks read one narrow query without looking tests up.
   */
  sessionId?: string;
  studentId: string;
  status: "in_progress" | "finished";
  /** 1 for the first attempt, then 2, 3… Attempts from before retakes existed have none: that is 1. */
  no?: number;
  items: AttemptItem[];
  /** question id → index into the question's options (not the shown position). */
  answers: Record<string, number>;
  /** question id → typed answer to an open question. */
  texts: Record<string, string>;
  violations: Array<{ reason: string; at: string; key?: string }>;
  /** The questions are on the student's screen; opening them again counts as leaving the test. */
  seen: boolean;
  startedAt: string;
  deadlineAt: string;
  finishedAt?: string;
  /** Stopped because of violations. */
  flagged: boolean;
  /** Score fields are filled once the attempt is finished. */
  scored: boolean;
  total: number;
  autoScore: number;
  score: number;
  pending: boolean;
  grades: Record<string, OpenGrade>;
}

/** The code a student types to join a course. `id` is the code itself. */
export interface JoinCodeRecord {
  id: string;
  courseId: string;
}

/**
 * A book, presentation or other file of the library. The file itself is in object storage (see server/storage);
 * the database keeps only what is needed to list it and to decide who may open it.
 */
export interface MaterialRecord {
  id: string;
  /** Students of any of these courses may open it, so one upload can serve several courses. */
  courseIds: string[];
  title: string;
  author?: string;
  description?: string;
  kind: MaterialKind;
  /** Students and mentors see only published material. */
  published: boolean;
  /** "uploading" until the file has arrived in storage and passed the checks. */
  status: "uploading" | "ready";
  ext: string;
  size: number;
  /** Object key in the bucket. Never sent to the browser. */
  storageKey: string;
  uploadedBy: string;
  createdAt: string;
  updatedAt: string;
  /** Set when students were told about it, so hiding and showing it again stays quiet. */
  announcedAt?: string;
  /** Students who have opened or downloaded it. */
  openedBy?: string[];
}

/* -------------------------------------------------------------------------- */
/* Flashcards with spaced repetition                                          */
/* -------------------------------------------------------------------------- */

/** A draft is being written, a published deck is what students study, an archived one is kept with its results. */
export type DeckStatus = "draft" | "published" | "archived";

/** A set of cards a teacher or a mentor wrote for one course. */
export interface DeckRecord {
  id: string;
  courseId: string;
  title: string;
  description?: string;
  status: DeckStatus;
  /** "flip": the student turns the card over and rates themselves. "type": they must type the answer and the server checks it. */
  answerMode: AnswerMode;
  /** How many cards a student meets for the first time each day. */
  newPerDay: number;
  /** How many repeats of known cards a student does at most each day. */
  reviewsPerDay: number;
  /** Kept equal to the number of cards after every change, so lists do not count. */
  cardCount: number;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  publishedAt?: string;
}

export interface CardRecord {
  id: string;
  deckId: string;
  front: string;
  back: string;
  /** A note shown with the answer: an example sentence, a rule, a source. */
  extra?: string;
  /** New cards are introduced in this order: the order the teacher wrote them. */
  position: number;
  createdAt: string;
  updatedAt: string;
}

/** What FSRS remembers about one card for one student. It exists from the first time the student answers the card. */
export interface CardStateRecord extends CardMemory {
  /** `${studentId}:${cardId}` */
  id: string;
  studentId: string;
  cardId: string;
  deckId: string;
  courseId: string;
  firstSeenAt: string;
  /** The browser's key for the last answer written, so an answer it sends twice on a bad connection counts once. */
  lastKey?: string;
  /** When this row was last written (not when the answer was given): the mobile app asks for what changed since. */
  changedAt?: string;
}

/** One answer. History only (it expires); the dashboards read `StudyDayRecord`. */
export interface ReviewLogRecord {
  id: string;
  studentId: string;
  cardId: string;
  deckId: string;
  courseId: string;
  rating: Rating;
  /** The card's state before this answer. */
  state: StateCode;
  durationMs: number;
  at: string;
  expireAt: Date;
}

/** What one student did in one deck on one study day. The numbers every progress screen is built from. */
export interface StudyDayRecord {
  /** `${studentId}:${deckId}:${day}` */
  id: string;
  studentId: string;
  deckId: string;
  courseId: string;
  /** Study day, "YYYY-MM-DD" (see lib/srs/day.ts). */
  day: string;
  /** Cards met for the first time. */
  newCards: number;
  /** Answers on cards that were new or on a learning step. */
  learns: number;
  /** Answers on cards that were due for repetition. */
  reviews: number;
  /** Answers of "Again" (or a wrong typed answer). */
  again: number;
  /** Answers given faster than anyone can read the card. */
  rushed: number;
  /** Time spent on cards, in ms (each card capped). */
  ms: number;
  /** The student's whole queue was empty after the last answer of the day. */
  cleared: boolean;
  firstAt: string;
  lastAt: string;
  expireAt: Date;
}

/** Collection name → record type. The single source of truth for the data store. */
export interface Records {
  users: UserRecord;
  categories: Category;
  courses: CourseRecord;
  enrollments: Enrollment;
  sessions: LiveSession;
  attendance: AttendanceRecord;
  hubs: HubRecord;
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
  tests: TestRecord;
  attempts: AttemptRecord;
  joinCodes: JoinCodeRecord;
  materials: MaterialRecord;
  decks: DeckRecord;
  cards: CardRecord;
  cardStates: CardStateRecord;
  reviewLogs: ReviewLogRecord;
  studyDays: StudyDayRecord;
}

export const lessonCount = (c: Pick<Course, "modules">) =>
  c.modules.reduce((n, m) => n + m.lessons.length, 0);

export const courseMinutes = (c: Pick<Course, "modules">) =>
  c.modules.reduce((n, m) => n + m.lessons.reduce((k, l) => k + l.durationMin, 0), 0);
