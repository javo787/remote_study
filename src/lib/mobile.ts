/** What the mobile app and `/api/mobile/v1` say to each other. Types only: both sides import them. */

export type WorkStatus = "assigned" | "missing" | "submitted" | "graded" | "returned";

export interface MobileAssignment {
  id: string;
  title: string;
  courseId: string;
  courseTitle: string;
  dueAt: string;
  maxScore: number;
  closed: boolean;
  status: WorkStatus;
  late: boolean;
  score?: number;
  submittedAt?: string;
  answer?: string;
  link?: string;
  images: string[];
  feedback?: string;
  canSubmit: boolean;
}

export interface MobileLesson {
  id: string;
  title: string;
  courseTitle: string;
  startsAt: string;
  durationMin: number;
}

/** The student as the profile screen shows them. */
export interface MobileUser {
  id: string;
  name: string;
  email: string;
  phone?: string;
  /** Delivery URL of their photo. */
  avatar?: string;
}

/** What a student changes about themselves. A field left out stays as it is; `avatar: null` takes the photo away. */
export interface ProfileChange {
  name?: string;
  phone?: string;
  avatar?: string | null;
}

export interface MobileSnapshot {
  serverNow: number;
  user: MobileUser;
  courses: Array<{ id: string; title: string }>;
  schedule: MobileLesson[];
  assignments: MobileAssignment[];
}

/** A one-off signature for one photo of homework, and the address the photo will have. */
export interface PhotoTicket {
  url: string;
  fields: Record<string, string>;
  delivery: string;
}
