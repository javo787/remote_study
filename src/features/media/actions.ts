"use server";

import { revalidatePath } from "next/cache";
import { assertPermission } from "@/server/auth";
import { deliveryUrl, signUpload, type UploadKind } from "@/server/cloudinary";
import { setCourseCover } from "@/server/dal/courses.dal";
import { setAvatar } from "@/server/dal/users.dal";

const PERMISSION = { avatar: "profile:edit-own", cover: "course:edit-own", video: "course:create" } as const;

async function uploader(kind: UploadKind) {
  const user = await assertPermission(PERMISSION[kind]);
  if (user.role === "student") throw new Error("forbidden");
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
