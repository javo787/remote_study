import "server-only";
import type { Role } from "@/types";
import { canManageInstructor } from "./_scope";

/** A mentor can open a lesson (its broadcast, its register) this long before it starts. */
export const SESSION_OPEN_EARLY_MIN = 15;

/** Whether this person may work with the lessons of the course: an admin, its teacher, that teacher's senior teacher, or a mentor assigned to it. */
export async function mayWorkWithCourse(user: { id: string; role: Role }, course: { instructorId: string; mentorIds?: string[] }): Promise<boolean> {
  if (user.role === "mentor") return !!course.mentorIds?.includes(user.id);
  return canManageInstructor(user, course.instructorId);
}
