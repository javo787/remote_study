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

export interface MobileSnapshot {
  serverNow: number;
  user: { id: string; name: string; email: string };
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
