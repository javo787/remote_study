import "server-only";

/** A mentor can open a lesson (its broadcast, its register) this long before it starts. */
export const SESSION_OPEN_EARLY_MIN = 15;

/** Whether this person may work with the lessons of the course: an admin, the course's teacher, or a mentor assigned to it. */
export function mayWorkWithCourse(user: { id: string; role: string }, course: { instructorId: string; mentorIds?: string[] }): boolean {
  return user.role === "admin" || (user.role === "teacher" && course.instructorId === user.id) || (user.role === "mentor" && !!course.mentorIds?.includes(user.id));
}
