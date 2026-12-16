import "server-only";
import { cache } from "react";
import { getStore } from "@/server/db";
import type { Filter } from "@/server/db/types";
import type { Role } from "@/types";

type Actor = { id: string; role: Role };

/**
 * Who the public "our teachers" list shows: every teacher, and a senior teacher only when he has chosen to be listed
 * (his team's courses carry his name regardless; this is about the list).
 */
export const LISTED_INSTRUCTORS = { $or: [{ role: "teacher" }, { role: "senior", showInDirectory: true }] };

/** Groups a senior teacher created for resale are joined by code only; the public catalogue never lists them. */
export const NOT_RESOLD = { resaleOf: { $exists: false } };

/**
 * Ids of the teachers and mentors a senior teacher leads. Suspended people stay on the team: their courses must not
 * become unmanageable the moment someone is suspended. Read once per request.
 */
export const teamMemberIds = cache(async (leadId: string): Promise<string[]> => {
  const { users } = await getStore();
  return (await users.find({ leadId }, { fields: ["id"] })).map((u) => u.id);
});

/**
 * Which courses a staff member runs, as a filter on `instructorId`: an admin all of them, a senior teacher his own and
 * his team's, a teacher his own. The one place that answers this question for the teacher-side screens.
 */
export async function instructorScope(user: Actor): Promise<Filter> {
  if (user.role === "admin") return {};
  if (user.role === "senior") return { instructorId: { $in: [user.id, ...(await teamMemberIds(user.id))] } };
  return { instructorId: user.id };
}

/** Whether `user` may act on the courses taught by `instructorId` (same rule as `instructorScope`, for one course). */
export async function canManageInstructor(user: Actor, instructorId: string): Promise<boolean> {
  if (user.role === "admin" || instructorId === user.id) return true;
  return user.role === "senior" && (await teamMemberIds(user.id)).includes(instructorId);
}
