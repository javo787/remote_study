import type { Role } from "@/types";

export const ROLES = ["student", "teacher", "mentor", "admin"] as const satisfies readonly Role[];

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
  "session:broadcast",
  "attendance:mark",
] as const;

/**
 * The person in the room with the students (the hub mentor). Not part of the student → teacher → admin ladder:
 * a mentor starts the lessons the teacher scheduled and marks who is in the room, nothing more.
 */
const MENTOR = ["session:broadcast", "attendance:mark", "profile:edit-own"] as const;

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
  "settings:platform",
] as const;

export type Permission = (typeof ADMIN)[number];

/** Permission matrix. Admin is a strict superset of teacher, teacher of student; the mentor stands apart. */
export const PERMISSIONS: Record<Role, readonly Permission[]> = {
  student: STUDENT,
  teacher: TEACHER,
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
  mentor: "/mentor",
  admin: "/admin",
};

export function homeForRole(role: Role): string {
  return HOME_BY_ROLE[role];
}

/** First path segment of each private area → roles that may enter it. */
export const AREA_ROLES: Record<string, readonly Role[]> = {
  dashboard: ["student", "teacher", "admin"],
  teacher: ["teacher", "admin"],
  mentor: ["mentor", "admin"],
  admin: ["admin"],
};
