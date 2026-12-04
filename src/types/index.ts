/** Cross-cutting types only. Domain types live next to their schema (server/db/schema.ts). */

export type Role = "student" | "teacher" | "admin";

export type Locale = "en" | "ru" | "tg" | "uz" | "ar";

/** Uniform return shape for every Server Action. */
export type ActionResult<T = undefined> =
  | { ok: true; message?: string; data?: T }
  | { ok: false; error: string; fieldErrors?: Record<string, string[]>; values?: Record<string, string> };

export type Direction = "ltr" | "rtl";
