"use server";

import { revalidatePath } from "next/cache";
import { parseYouTubeId } from "@/lib/media";
import { redirect } from "next/navigation";
import { fieldErrors, formValues } from "@/lib/form";
import { withLocale } from "@/lib/i18n";
import { ForbiddenError, UnauthorizedError } from "@/server/errors";
import { createCourse, listCategories, type NewCourseInput } from "@/server/dal/courses.dal";
import type { ActionResult, Locale } from "@/types";
import { draftCourseSchema, submitCourseSchema } from "./schema";

type State = ActionResult | null;

function parseCurriculum(raw: string | undefined): unknown[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

/**
 * Create a course owned by the signed-in instructor.
 * `submit` is the default intent; a submit button with `name="intent" value="draft|submit"`
 * overrides it, which lets one form carry both "Save as draft" and "Submit for review".
 */
export async function createCourseAction(locale: Locale, submit: boolean, _prev: State, formData: FormData): Promise<State> {
  const values = formValues(formData);
  const intent = values.intent === "draft" ? false : values.intent === "submit" ? true : submit;
  const { intent: _i, ...echo } = values;

  const raw = { ...values, curriculum: parseCurriculum(values.curriculum) };
  const parsed = intent ? submitCourseSchema.safeParse(raw) : draftCourseSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: "invalid", fieldErrors: fieldErrors(parsed.error), values: echo };

  const categories = await listCategories();
  if (!categories.some((c) => c.id === parsed.data.categoryId)) {
    return { ok: false, error: "invalid", fieldErrors: { categoryId: ["invalid"] }, values: echo };
  }

  // Drafts keep only the modules/lessons that are complete enough to store.
  const modules: NewCourseInput["modules"] = intent
    ? (submitCourseSchema.parse(raw).curriculum as NewCourseInput["modules"])
    : parseDraftModules(parsed.data.curriculum);

  const input: NewCourseInput = {
    title: parsed.data.title,
    summary: parsed.data.summary,
    categoryId: parsed.data.categoryId,
    format: parsed.data.format,
    level: parsed.data.level,
    price: parsed.data.price,
    compareAtPrice: parsed.data.compareAtPrice,
    modules,
  };

  let id: string;
  try {
    id = await createCourse(input, intent);
  } catch (error) {
    if (error instanceof UnauthorizedError || error instanceof ForbiddenError) return { ok: false, error: "forbidden", values: echo };
    return { ok: false, error: "generic", values: echo };
  }

  revalidatePath(withLocale(locale, "/teacher/courses"));
  revalidatePath(withLocale(locale, "/teacher"));
  revalidatePath(withLocale(locale, "/admin/courses/approvals"));
  redirect(`${withLocale(locale, `/teacher/courses/${id}`)}?created=${intent ? "submitted" : "draft"}`);
}

function parseDraftModules(curriculum: unknown[]): NewCourseInput["modules"] {
  const out: NewCourseInput["modules"] = [];
  for (const m of curriculum) {
    const mod = m as { title?: unknown; lessons?: unknown };
    const title = typeof mod.title === "string" ? mod.title.trim() : "";
    const lessons = Array.isArray(mod.lessons) ? mod.lessons : [];
    const kept: NewCourseInput["modules"][number]["lessons"] = [];
    for (const l of lessons) {
      const lesson = l as { title?: unknown; durationMin?: unknown; kind?: unknown; video?: unknown };
      const lt = typeof lesson.title === "string" ? lesson.title.trim() : "";
      const minutes = Number(lesson.durationMin);
      const kind = lesson.kind;
      if (lt && Number.isFinite(minutes) && minutes >= 1 && (kind === "video" || kind === "reading" || kind === "quiz" || kind === "live")) {
        kept.push({ title: lt.slice(0, 120), durationMin: Math.min(600, Math.round(minutes)), kind, video: typeof lesson.video === "string" ? parseYouTubeId(lesson.video) : undefined });
      }
    }
    if (title && kept.length > 0) out.push({ title: title.slice(0, 120), lessons: kept });
  }
  return out;
}
