import type { Locale } from "@/types";
import { en, type DeepPartial, type Dictionary } from "./dictionaries/en";
import { ru } from "./dictionaries/ru";
import { tg } from "./dictionaries/tg";
import { uz } from "./dictionaries/uz";

export type { Dictionary };

export const LOCALES = ["en", "ru", "tg", "uz"] as const satisfies readonly Locale[];
export const DEFAULT_LOCALE: Locale = "en";
export const LOCALE_COOKIE = "NEXT_LOCALE";

export const LOCALE_META: Record<Locale, { code: string; native: string; short: string }> = {
  en: { code: "en", native: "English", short: "EN" },
  ru: { code: "ru", native: "Русский", short: "RU" },
  tg: { code: "tg", native: "Тоҷикӣ", short: "TJ" },
  uz: { code: "uz", native: "Oʻzbekcha", short: "UZ" },
};

export function isLocale(value: unknown): value is Locale {
  return typeof value === "string" && (LOCALES as readonly string[]).includes(value);
}

const partials: Record<Locale, DeepPartial<Dictionary>> = { en, ru, tg, uz };

function merge<T>(base: T, over: unknown): T {
  if (!over) return base;
  const out: Record<string, unknown> = Array.isArray(base) ? ([...base] as unknown as Record<string, unknown>) : { ...(base as object) };
  for (const [k, v] of Object.entries(over as Record<string, unknown>)) {
    if (v === undefined) continue;
    const b = (base as Record<string, unknown>)[k];
    out[k] = v && typeof v === "object" && !Array.isArray(v) && b && typeof b === "object" ? merge(b, v) : v;
  }
  return out as T;
}

const cache = new Map<Locale, Dictionary>();

/** Dictionary for a locale; any key missing from the translation falls back to English. */
export function getDictionary(locale: Locale): Dictionary {
  let d = cache.get(locale);
  if (!d) {
    d = locale === "en" ? en : (merge(en, partials[locale]) as Dictionary);
    cache.set(locale, d);
  }
  return d;
}

/** A built-in course category in the reader's language; any other keeps its stored name. */
export function categoryName(t: Dictionary, id: string, stored: string): string {
  const names: Record<string, string> = t.public.categories;
  return Object.hasOwn(names, id) ? names[id]! : stored;
}

/** Tiny `{name}` interpolation. */
export function fmt(template: string, vars: Record<string, string | number> = {}): string {
  return template.replace(/\{(\w+)\}/g, (_, k: string) => (k in vars ? String(vars[k]) : `{${k}}`));
}

/** Prefix a path with the locale. `withLocale("ru", "/courses")` → `/ru/courses`. */
export function withLocale(locale: Locale, path: string): string {
  if (/^https?:\/\//.test(path)) return path;
  const clean = path.startsWith("/") ? path : `/${path}`;
  return clean === "/" ? `/${locale}` : `/${locale}${clean}`;
}

/** Split `/ru/dashboard/x` → { locale: "ru", rest: "/dashboard/x" }. */
export function splitLocale(pathname: string): { locale: Locale | null; rest: string } {
  const [, first, ...tail] = pathname.split("/");
  if (isLocale(first)) return { locale: first, rest: `/${tail.join("/")}`.replace(/\/$/, "") || "/" };
  return { locale: null, rest: pathname };
}

/** Best match from an Accept-Language header. */
export function detectLocale(header: string | null | undefined): Locale {
  if (!header) return DEFAULT_LOCALE;
  const ranked = header
    .split(",")
    .map((part) => {
      const [tag, q] = part.trim().split(";q=");
      return { tag: (tag ?? "").toLowerCase(), q: q ? Number(q) : 1 };
    })
    .sort((a, b) => b.q - a.q);
  for (const { tag } of ranked) {
    const base = tag.split("-")[0] ?? "";
    if (isLocale(base)) return base;
    if (base === "tj") return "tg";
  }
  return DEFAULT_LOCALE;
}
