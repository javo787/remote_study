import { isLocale } from "@/lib/i18n";
import type { Locale } from "@/types";

/** Beats are sent every 30 s while the tab is visible; a longer silence means the tab slept, so it is not counted. */
export const HEARTBEAT_MS = 30_000;
export const MAX_GAP_SECONDS = 90;

export const USAGE_RANGES = [7, 30, 90] as const;
export type UsageRange = (typeof USAGE_RANGES)[number];
/** Activity rows are kept this long (TTL), which is also the longest range the admin can look at. */
export const USAGE_RETENTION_DAYS = 90;

export const parseRange = (raw: string | undefined): UsageRange => (USAGE_RANGES as readonly number[]).includes(Number(raw)) ? (Number(raw) as UsageRange) : 30;

const SEGMENT = /^[a-z0-9-]{1,48}$/;
const AREAS = new Set(["dashboard", "teacher", "senior", "mentor", "admin"]);

export interface PortalLocation {
  /** "dashboard", "dashboard/courses", "teacher/schedule", "admin/users" … */
  area: string;
  /** Set only while a student has one of their courses open. */
  courseId?: string;
}

/**
 * Maps a pathname to where the person is. Only the section is kept (never the full URL or query),
 * so the log says "used the calendar", not what they looked at inside it.
 */
export function parsePortalPath(pathname: string): { locale: Locale; at: PortalLocation } | null {
  const parts = pathname.split("?")[0]!.split("/").filter(Boolean);
  const [locale, root, section, third] = parts;
  if (!locale || !isLocale(locale) || !root || !AREAS.has(root)) return null;
  if (section && !SEGMENT.test(section)) return null;
  const area = section ? `${root}/${section}` : root;
  const courseId = area === "dashboard/courses" && third && SEGMENT.test(third) ? third : undefined;
  return { locale, at: { area, courseId } };
}

/** "2h 15m", "12m", "45s" — unit letters come from the dictionary so every language reads naturally. */
export function formatDuration(seconds: number, u: { h: string; m: string; s: string }): string {
  const s = Math.max(0, Math.round(seconds));
  if (s < 60) return `${s}${u.s}`;
  const totalMin = Math.round(s / 60);
  if (totalMin < 60) return `${totalMin}${u.m}`;
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  return m ? `${h}${u.h} ${m}${u.m}` : `${h}${u.h}`;
}
