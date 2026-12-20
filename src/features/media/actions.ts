"use server";

import { revalidatePath } from "next/cache";
import { assertPermission } from "@/server/auth";
import { deliveryUrl, signUpload, type UploadKind } from "@/server/cloudinary";
import { setCourseCover } from "@/server/dal/courses.dal";
import { setAvatar } from "@/server/dal/users.dal";

const PERMISSION = { avatar: "profile:edit-own", cover: "course:edit-own", video: "course:create", work: "calendar:view" } as const;

/** A student can sign this many photo uploads per hour: enough for a week of homework, too few to fill the storage. */
const WORK_SIGNS_PER_HOUR = 30;
const signed = new Map<string, number[]>();

async function uploader(kind: UploadKind) {
  const user = await assertPermission(PERMISSION[kind]);
  // Students upload photos of their own work and nothing else; teachers upload the rest and never a student's work.
  if ((kind === "work") !== (user.role === "student")) throw new Error("forbidden");
  if (kind === "work") {
    const now = Date.now();
    const recent = (signed.get(user.id) ?? []).filter((t) => now - t < 3_600_000);
    if (recent.length >= WORK_SIGNS_PER_HOUR) throw new Error("rate-limited");
    signed.set(user.id, [...recent, now]);
  }
  return user;
}

export async function signUploadAction(kind: UploadKind) {
  if (!Object.hasOwn(PERMISSION, kind)) return null;
  const user = await uploader(kind);
  return signUpload(kind, user.id) ?? null;
}

/** Stores the uploaded file and returns its delivery URL. `courseId` is needed for a cover only. */
export async function saveUploadAction(kind: UploadKind, publicId: string, courseId?: string) {
  if (!Object.hasOwn(PERMISSION, kind)) return null;
  const user = await uploader(kind);
  const url = deliveryUrl(kind, user.id, String(publicId));
  if (!url) return null;
  if (kind === "avatar") await setAvatar(url);
  if (kind === "cover") await setCourseCover(String(courseId), url);
  if (kind !== "video") revalidatePath("/", "layout");
  return url;
}
