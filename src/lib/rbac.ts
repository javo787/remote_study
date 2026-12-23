import type { Role } from "@/types";

export const ROLES = ["student", "teacher", "senior", "mentor", "admin"] as const satisfies readonly Role[];

export function isRole(value: unknown): value is Role {
  return typeof value === "string" && (ROLES as readonly string[]).includes(value);
}

const STUDENT = [
  "course:view-enrolled",
  "course:enroll",
  "course:save",
  "calendar:view",
  "certificate:view-own",
  "message:send",
  "profile:edit-own",
  "test:take",
  "material:read",
  "cards:study",
] as const;

const TEACHER = [
  ...STUDENT,
  "course:create",
  "course:edit-own",
  "course:view-students",
  "schedule:manage",
  "assignment:manage",
  "analytics:view-own",
  "review:view-own",
  "test:manage",
  "course:join-code",
  "session:broadcast",
  "attendance:mark",
  "check:run",
  "material:manage",
  "cards:manage",
  "cards:progress",
] as const;

/**
 * Senior teacher: appointed by an admin. Teaches like any teacher and, on top of that, runs a team of teachers and
 * mentors (sees and manages their courses, schedule and mentors) and may resell the team's lessons to new groups.
 * Course approval, finance and user management stay with the admin.
 *
 * `cards:import` is bringing cards in from outside: an Anki package or text export, or a pasted list. Only a senior
 * teacher and an admin do that; every other deck manager adds the cards of a deck one at a time.
 */
const SENIOR = [...TEACHER, "team:manage", "resale:manage", "cards:import"] as const;

/**
 * The person in the room with the students (the hub mentor). Not part of the student → teacher → admin ladder:
 * a mentor starts the lessons the teacher scheduled, marks who is in the room, opens the materials of those
 * classes, and keeps the card decks and the daily practice of the class they sit with.
 */
const MENTOR = ["session:broadcast", "attendance:mark", "check:run", "class:view", "material:read", "profile:edit-own", "cards:manage", "cards:progress"] as const;

const ADMIN = [
  ...TEACHER,
  "course:edit-any",
  "course:approve",
  "user:view",
  "user:manage",
  "finance:view",
  "payout:manage",
  "certificate:issue",
  "certificate:revoke",
  "analytics:view-all",
  "hub:manage",
  "class:view",
  "settings:platform",
  "cards:import",
] as const;

export type Permission = (typeof ADMIN)[number] | (typeof SENIOR)[number];

/** Permission matrix. Admin ⊃ teacher ⊃ student and senior ⊃ teacher; the mentor stands apart. Only `senior` leads a team. */
export const PERMISSIONS: Record<Role, readonly Permission[]> = {
  student: STUDENT,
  teacher: TEACHER,
  senior: SENIOR,
  mentor: MENTOR,
  admin: ADMIN,
};

export function can(role: Role | undefined | null, permission: Permission): boolean {
  if (!role) return false;
  return PERMISSIONS[role].includes(permission);
}

/** Landing route (without locale prefix) for each role after sign-in. */
export const HOME_BY_ROLE: Record<Role, string> = {
  student: "/dashboard",
  teacher: "/teacher",
  senior: "/senior",
  mentor: "/mentor",
  admin: "/admin",
};

/** Badge colour of a role in the admin lists. */
export function roleTone(role: Role): "brand" | "info" | "neutral" {
  return role === "admin" ? "brand" : role === "teacher" || role === "senior" ? "info" : "neutral";
}

export function homeForRole(role: Role): string {
  return HOME_BY_ROLE[role];
}

/** First path segment of each private area → roles that may enter it. */
export const AREA_ROLES: Record<string, readonly Role[]> = {
  dashboard: ["student", "teacher", "senior", "admin"],
  teacher: ["teacher", "senior", "admin"],
  // The team area is for the person who leads a team; an admin has no team to look at.
  senior: ["senior"],
  mentor: ["mentor", "admin"],
  admin: ["admin"],
};
