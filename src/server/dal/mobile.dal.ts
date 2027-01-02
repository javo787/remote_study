import "server-only";
import type { MobileSnapshot, MobileUser, ProfileChange } from "@/lib/mobile";
import { assertPermission } from "@/server/auth";
import { invalidate } from "@/server/cache";
import { ownAvatarUrl } from "@/server/cloudinary";
import { getStore } from "@/server/db";
import { patch } from "@/server/db/types";
import { ForbiddenError, NotFoundError } from "@/server/errors";
import { myCourseDocs, myEnrollments } from "./_mine";
import { listMyAssignmentDetails } from "./homework.dal";

const SCHEDULE_DAYS = 30;

async function mobileUser(id: string): Promise<MobileUser> {
  const { users } = await getStore();
  const u = await users.findOne({ id }, { fields: ["id", "name", "email", "phone", "avatar"] });
  if (!u) throw new NotFoundError();
  return { id: u.id, name: u.name, email: u.email, ...(u.phone ? { phone: u.phone } : {}), ...(u.avatar ? { avatar: u.avatar } : {}) };
}

/**
 * The student changes their own name, phone or photo from the app. Only what is sent is written (the site's form also
 * has a country, which this must not wipe). A photo is taken only from the student's own upload folder.
 */
export async function updateMobileProfile(change: ProfileChange): Promise<MobileUser> {
  const user = await assertPermission("profile:edit-own");
  if (typeof change.avatar === "string" && !ownAvatarUrl(user.id, change.avatar)) throw new ForbiddenError("foreign-photo");
  const fields = {
    ...(change.name === undefined ? {} : { name: change.name }),
    ...(change.phone === undefined ? {} : { phone: change.phone || undefined }),
    ...(change.avatar === undefined ? {} : { avatar: change.avatar ?? undefined }),
  };
  if (Object.keys(fields).length) {
    const { users } = await getStore();
    await users.update({ id: user.id }, patch(fields));
    await invalidate("public:");
  }
  return mobileUser(user.id);
}

/**
 * Everything but the cards that the mobile app keeps for working without a connection, in one answer: a slow line
 * pays for one round trip. Lessons carry no meeting link: students never get it (see broadcast.dal.ts).
 */
export async function getMobileSnapshot(now = Date.now()): Promise<MobileSnapshot> {
  const user = await assertPermission("calendar:view");
  if (user.role !== "student") throw new ForbiddenError();
  const { sessions } = await getStore();
  const courseIds = (await myEnrollments(user.id)).map((e) => e.courseId);
  const [me, courses, lessons, assignments] = await Promise.all([
    mobileUser(user.id),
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
    user: me,
    courses: courses.map((c) => ({ id: c.id, title: c.title })),
    schedule: lessons.map((s) => ({ id: s.id, title: s.title, courseTitle: titleOf.get(s.courseId) ?? "", startsAt: s.startsAt, durationMin: s.durationMin })),
    assignments,
  };
}
