"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { fieldErrors } from "@/lib/form";
import { isLocale, withLocale } from "@/lib/i18n";
import { createImportUpload, importFromPackage, previewImport, type ImportPreview, type ImportTicket, type PackageOutcome } from "@/server/dal/anki.dal";
import { CardsError } from "@/server/dal/cards.core";
import { addCards, copyDeck, deleteCard, deleteDeck, importCards, saveDeck, setDeckStatus, updateCard } from "@/server/dal/decks.dal";
import { remindStudents, type RemindOutcome } from "@/server/dal/progress.dal";
import { ForbiddenError, NotFoundError, UnauthorizedError } from "@/server/errors";
import type { ActionResult } from "@/types";
import { cardSchema, deckSchema, type Area } from "./schema";

/**
 * The teacher's and the mentor's side of the flashcards. Every function checks its own arguments (a Server Action can be
 * called with anything), then leaves the rules and the permission checks to the DAL.
 */

function failure(error: unknown): ActionResult<never> {
  if (error instanceof CardsError) return { ok: false, error: error.code };
  if (error instanceof UnauthorizedError || error instanceof ForbiddenError) return { ok: false, error: "forbidden" };
  if (error instanceof NotFoundError) return { ok: false, error: "notFound" };
  console.error("[cards] action failed", error);
  return { ok: false, error: "generic" };
}

const areaOf = (value: unknown): Area => (value === "mentor" ? "mentor" : "teacher");
const idOk = (value: unknown): value is string => typeof value === "string" && value.length > 0 && value.length <= 64;
const bad = { ok: false as const, error: "notFound" };
/** The name of a package waiting in the bucket, and the deck of it that was picked (`null`: all of it); the DAL checks both again. */
const keyOk = (value: unknown): value is string => typeof value === "string" && value.length > 0 && value.length <= 200;
const pickOk = (value: unknown): value is string | null => value === null || idOk(value);

/** Pages that show decks: the list, the deck's own pages and what the students see. */
function refresh(locale: string, area: Area, deckId?: string, students = false) {
  const l = isLocale(locale) ? locale : "en";
  revalidatePath(withLocale(l, `/${area}/cards`));
  if (deckId) revalidatePath(withLocale(l, `/${area}/cards/${deckId}`), "layout");
  if (students) revalidatePath(withLocale(l, "/dashboard/cards"));
}

export async function saveDeckAction(locale: string, area: Area, deckId: string | null, input: unknown): Promise<ActionResult<string>> {
  if (deckId !== null && !idOk(deckId)) return bad;
  const parsed = deckSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "invalid", fieldErrors: fieldErrors(parsed.error) };
  try {
    const { description, ...rest } = parsed.data;
    const id = await saveDeck(deckId, { ...rest, ...(description ? { description } : {}) });
    refresh(locale, areaOf(area), id);
    return { ok: true, data: id };
  } catch (error) {
    return failure(error);
  }
}

export async function setDeckStatusAction(locale: string, area: Area, deckId: string, status: "draft" | "published"): Promise<ActionResult> {
  if (!idOk(deckId)) return bad;
  if (status !== "draft" && status !== "published") return { ok: false, error: "invalid" };
  try {
    await setDeckStatus(deckId, status);
    refresh(locale, areaOf(area), deckId, true);
    return { ok: true };
  } catch (error) {
    return failure(error);
  }
}

export async function deleteDeckAction(locale: string, area: Area, deckId: string): Promise<ActionResult> {
  if (!idOk(deckId)) return bad;
  try {
    await deleteDeck(deckId);
  } catch (error) {
    return failure(error);
  }
  refresh(locale, areaOf(area), undefined, true);
  // The page being looked at is gone: leave from the server so it never renders as "not found".
  redirect(withLocale(isLocale(locale) ? locale : "en", `/${areaOf(area)}/cards`));
}

export async function copyDeckAction(locale: string, area: Area, deckId: string, courseId: string): Promise<ActionResult<string>> {
  if (!idOk(deckId) || !idOk(courseId)) return bad;
  try {
    const id = await copyDeck(deckId, courseId);
    refresh(locale, areaOf(area), id);
    return { ok: true, data: id };
  } catch (error) {
    return failure(error);
  }
}

export async function addCardAction(locale: string, area: Area, deckId: string, input: unknown): Promise<ActionResult<{ added: number; duplicates: number }>> {
  if (!idOk(deckId)) return bad;
  const parsed = cardSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "invalid", fieldErrors: fieldErrors(parsed.error) };
  try {
    const outcome = await addCards(deckId, [{ front: parsed.data.front, back: parsed.data.back, ...(parsed.data.extra ? { extra: parsed.data.extra } : {}) }]);
    refresh(locale, areaOf(area), deckId);
    return { ok: true, data: outcome };
  } catch (error) {
    return failure(error);
  }
}

export async function importCardsAction(locale: string, area: Area, deckId: string, source: string): Promise<ActionResult<{ added: number; duplicates: number; skipped: number }>> {
  if (!idOk(deckId) || typeof source !== "string") return bad;
  try {
    const { added, duplicates, skipped } = await importCards(deckId, source);
    refresh(locale, areaOf(area), deckId);
    return { ok: true, data: { added, duplicates, skipped } };
  } catch (error) {
    return failure(error);
  }
}

/** Anki packages: the browser sends the file to the bucket itself, and these steps only name it, look inside and add its cards. */
export async function prepareApkgUploadAction(deckId: string, file: { name: string; size: number }): Promise<ActionResult<ImportTicket>> {
  if (!idOk(deckId) || typeof file?.name !== "string" || file.name.length > 255 || typeof file.size !== "number") return bad;
  try {
    return { ok: true, data: await createImportUpload(deckId, { name: file.name, size: file.size }) };
  } catch (error) {
    return failure(error);
  }
}

export async function previewApkgAction(deckId: string, key: string, pick: string | null): Promise<ActionResult<ImportPreview>> {
  if (!idOk(deckId) || !keyOk(key) || !pickOk(pick)) return bad;
  try {
    return { ok: true, data: await previewImport(deckId, key, pick) };
  } catch (error) {
    return failure(error);
  }
}

export async function importApkgAction(locale: string, area: Area, deckId: string, key: string, pick: string | null): Promise<ActionResult<PackageOutcome>> {
  if (!idOk(deckId) || !keyOk(key) || !pickOk(pick)) return bad;
  try {
    const outcome = await importFromPackage(deckId, key, pick);
    refresh(locale, areaOf(area), deckId);
    return { ok: true, data: outcome };
  } catch (error) {
    return failure(error);
  }
}

export async function updateCardAction(locale: string, area: Area, deckId: string, cardId: string, input: unknown): Promise<ActionResult> {
  if (!idOk(deckId) || !idOk(cardId)) return bad;
  const parsed = cardSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "invalid", fieldErrors: fieldErrors(parsed.error) };
  try {
    await updateCard(deckId, cardId, { front: parsed.data.front, back: parsed.data.back, ...(parsed.data.extra ? { extra: parsed.data.extra } : {}) });
    refresh(locale, areaOf(area), deckId);
    return { ok: true };
  } catch (error) {
    return failure(error);
  }
}

export async function deleteCardAction(locale: string, area: Area, deckId: string, cardId: string): Promise<ActionResult> {
  if (!idOk(deckId) || !idOk(cardId)) return bad;
  try {
    await deleteCard(deckId, cardId);
    refresh(locale, areaOf(area), deckId);
    return { ok: true };
  } catch (error) {
    return failure(error);
  }
}

export async function remindAction(courseId: string): Promise<ActionResult<RemindOutcome>> {
  if (!idOk(courseId)) return bad;
  try {
    return { ok: true, data: await remindStudents(courseId) };
  } catch (error) {
    return failure(error);
  }
}
