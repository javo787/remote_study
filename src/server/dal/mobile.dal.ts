import "server-only";
import type { MobileSnapshot } from "@/lib/mobile";
import { assertPermission } from "@/server/auth";
import { getStore } from "@/server/db";
import { ForbiddenError } from "@/server/errors";
import { myCourseDocs, myEnrollments } from "./_mine";
import { listMyAssignmentDetails } from "./homework.dal";

const SCHEDULE_DAYS = 30;

/**
 * Everything but the cards that the mobile app keeps for working without a connection, in one answer: a slow line
 * pays for one round trip. Lessons carry no meeting link: students never get it (see broadcast.dal.ts).
 */
export async function getMobileSnapshot(now = Date.now()): Promise<MobileSnapshot> {
  const user = await assertPermission("calendar:view");
  if (user.role !== "student") throw new ForbiddenError();
  const { sessions } = await getStore();
  const courseIds = (await myEnrollments(user.id)).map((e) => e.courseId);
  const [courses, lessons, assignments] = await Promise.all([
    myCourseDocs(user.id),
    courseIds.length
      ? sessions.find(
          {
            courseId: { $in: courseIds },
            status: { $in: ["scheduled", "live"] },
            startsAt: { $gte: new Date(now - 6 * 3_600_000).toISOString(), $lte: new Date(now + SCHEDULE_DAYS * 86_400_000).toISOString() },
          },
          { fields: ["id", "title", "courseId", "startsAt", "durationMin"], sort: { startsAt: 1 } },
        )
      : [],
    listMyAssignmentDetails(now),
  ]);
  const titleOf = new Map(courses.map((c) => [c.id, c.title]));
  return {
    serverNow: now,
    user: { id: user.id, name: user.name, email: user.email },
    courses: courses.map((c) => ({ id: c.id, title: c.title })),
    schedule: lessons.map((s) => ({ id: s.id, title: s.title, courseTitle: titleOf.get(s.courseId) ?? "", startsAt: s.startsAt, durationMin: s.durationMin })),
    assignments,
  };
}
