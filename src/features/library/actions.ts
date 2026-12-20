"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { fieldErrors } from "@/lib/form";
import { isLocale, withLocale } from "@/lib/i18n";
import { siteUrl } from "@/lib/seo";
import {
  cancelUpload, checkStorage, completeUpload, createUpload, deleteMaterial, setMaterialPublished, setupStorageCors, updateMaterial, type UploadTicket,
} from "@/server/dal/library.dal";
import { ForbiddenError, LibraryError, NotFoundError, UnauthorizedError } from "@/server/errors";
import type { ActionResult } from "@/types";
import { idSchema, materialSchema, uploadSchema } from "./schema";

const PAGES = ["/teacher/library", "/dashboard/library", "/mentor/library", "/admin/library"];

function failure(error: unknown): ActionResult<never> {
  if (error instanceof LibraryError) return { ok: false, error: error.code };
  if (error instanceof UnauthorizedError || error instanceof ForbiddenError) return { ok: false, error: "forbidden" };
  if (error instanceof NotFoundError) return { ok: false, error: "notFound" };
  console.error("[library] action failed", error);
  return { ok: false, error: "generic" };
}

async function run<T>(work: () => Promise<T>): Promise<ActionResult<T>> {
  try {
    return { ok: true, data: await work() };
  } catch (error) {
    return failure(error);
  }
}

/** The same, for work that returns nothing. */
async function done(work: () => Promise<void>): Promise<ActionResult> {
  const res = await run(work);
  return res.ok ? { ok: true } : res;
}

/** …and for changes the lists must show. */
async function change(locale: string, work: () => Promise<void>): Promise<ActionResult> {
  const res = await done(work);
  const l = isLocale(locale) ? locale : "en";
  // Also after a failure: a rejected file or a vanished entry changes the list too.
  for (const p of PAGES) revalidatePath(withLocale(l, p));
  return res;
}

const badId = { ok: false as const, error: "notFound" };

export async function createUploadAction(input: unknown): Promise<ActionResult<UploadTicket>> {
  const parsed = uploadSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "invalid", fieldErrors: fieldErrors(parsed.error) };
  return run(() => createUpload(parsed.data));
}

export async function completeUploadAction(locale: string, id: string): Promise<ActionResult> {
  if (!idSchema.safeParse(id).success) return badId;
  return change(locale, () => completeUpload(id));
}

export async function cancelUploadAction(id: string): Promise<ActionResult> {
  if (!idSchema.safeParse(id).success) return badId;
  return done(() => cancelUpload(id));
}

export async function updateMaterialAction(locale: string, id: string, input: unknown): Promise<ActionResult> {
  if (!idSchema.safeParse(id).success) return badId;
  const parsed = materialSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "invalid", fieldErrors: fieldErrors(parsed.error) };
  return change(locale, () => updateMaterial(id, parsed.data));
}

export async function setMaterialPublishedAction(locale: string, id: string, published: boolean): Promise<ActionResult> {
  if (!idSchema.safeParse(id).success || typeof published !== "boolean") return badId;
  return change(locale, () => setMaterialPublished(id, published));
}

export async function deleteMaterialAction(locale: string, id: string): Promise<ActionResult> {
  if (!idSchema.safeParse(id).success) return badId;
  return change(locale, () => deleteMaterial(id));
}

/** Where a browser can be when it uploads: the page asking now, the own domain and Render's address. */
async function siteOrigins(): Promise<string[]> {
  const asked = (await headers()).get("origin");
  const origins = [asked, siteUrl(), process.env.RENDER_EXTERNAL_URL].flatMap((url) => {
    try {
      return url ? [new URL(url).origin] : [];
    } catch {
      return [];
    }
  });
  return [...new Set(origins)];
}

export async function checkStorageAction(): Promise<ActionResult<Awaited<ReturnType<typeof checkStorage>>>> {
  const [origin] = await siteOrigins();
  return run(() => checkStorage(origin ?? siteUrl()));
}

export async function setupStorageCorsAction(): Promise<ActionResult> {
  const origins = await siteOrigins();
  return done(() => setupStorageCors(origins));
}
