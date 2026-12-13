import "server-only";
import { addDays, zonedToInstant, zoned } from "@/lib/date";
import { USAGE_RETENTION_DAYS } from "@/lib/usage";
import type { ActivityRecord, Db } from "./schema";
import type { Locale } from "@/types";

/** Small deterministic PRNG so every fresh demo database tells the same story. */
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
}
const hash = (s: string) => [...s].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) >>> 0, 7);

type Weighted<T> = ReadonlyArray<readonly [T, number]>;
const pick = <T,>(r: () => number, list: Weighted<T>): T => {
  const total = list.reduce((n, [, w]) => n + w, 0);
  let x = r() * total;
  for (const [v, w] of list) if ((x -= w) <= 0) return v;
  return list[list.length - 1]![0];
};

const STUDENT_AREAS: Weighted<string> = [["dashboard/courses", 46], ["dashboard", 14], ["dashboard/calendar", 12], ["dashboard/messages", 10], ["dashboard/saved", 6], ["dashboard/certificates", 5], ["dashboard/settings", 3]];
const TEACHER_AREAS: Weighted<string> = [["teacher/courses", 28], ["teacher", 14], ["teacher/messages", 14], ["teacher/students", 12], ["teacher/schedule", 10], ["teacher/assignments", 10], ["teacher/analytics", 7], ["teacher/reviews", 3], ["teacher/settings", 2]];
const MENTOR_AREAS: Weighted<string> = [["mentor", 94], ["mentor/settings", 6]];
const ADMIN_AREAS: Weighted<string> = [["admin", 22], ["admin/users", 26], ["admin/courses", 20], ["admin/finance", 14], ["admin/analytics", 10], ["admin/settings", 5], ["admin/certificates", 3]];
const LOCALES: Weighted<Locale> = [["ru", 44], ["en", 26], ["tg", 16], ["uz", 14]];

/**
 * Thirty days of believable usage for the demo accounts: each person has their own rhythm
 * (how often they show up, phone vs laptop, language), quieter weekends, today only up to "now".
 */
export function demoActivity(seed: Db, now = new Date()): ActivityRecord[] {
  const nowZ = zoned(now);
  const today = nowZ.key;
  const enrolled = new Map<string, string[]>();
  for (const e of seed.enrollments) enrolled.set(e.studentId, [...(enrolled.get(e.studentId) ?? []), e.courseId]);
  const rows: ActivityRecord[] = [];

  seed.users.forEach((u, idx) => {
    if (u.status !== "active") return;
    const r = rng(hash(u.id));
    const engagement = u.role === "teacher" ? 0.8 : u.role === "admin" ? 0.6 : u.role === "mentor" ? 0.5 : 0.12 + r() * 0.7;
    const mobile = u.role === "student" ? r() < 0.55 : u.role === "teacher" ? r() < 0.15 : false;
    const locale = pick(r, LOCALES);
    const areas = u.role === "teacher" ? TEACHER_AREAS : u.role === "admin" ? ADMIN_AREAS : u.role === "mentor" ? MENTOR_AREAS : STUDENT_AREAS;
    const joinedKey = zoned(new Date(u.joinedAt)).key;

    for (let back = 29; back >= 0; back--) {
      const key = addDays(today, -back);
      if (key < joinedKey) continue;
      const weekday = new Date(`${key}T12:00:00Z`).getUTCDay();
      const weekend = weekday === 0 || weekday === 6;
      if (r() > engagement * (weekend ? (u.role === "student" ? 0.8 : 0.3) : 1)) continue;

      const sessions = 1 + Math.floor(r() * (u.role === "student" ? 2.4 : 3.2));
      for (let k = 0; k < sessions; k++) {
        const hour = u.role === "student" ? 9 + Math.floor(r() * 14) : 8 + Math.floor(r() * 10);
        if (back === 0 && hour >= nowZ.hour) continue; // nothing in the future
        const started = zonedToInstant(key, hour, Math.floor(r() * 60));
        const minutes = u.role === "student" ? 3 + Math.floor(r() * r() * 70) : 6 + Math.floor(r() * 50);
        let left = minutes * 60;
        const areaSeconds: Record<string, number> = {};
        const courseSeconds: Record<string, number> = {};
        const steps = 1 + Math.floor(r() * 3);
        for (let s = 0; s < steps && left > 0; s++) {
          const area = pick(r, areas);
          const part = s === steps - 1 ? left : Math.max(30, Math.floor(left * (0.3 + r() * 0.4)));
          areaSeconds[area] = (areaSeconds[area] ?? 0) + part;
          const mine = enrolled.get(u.id);
          if (area === "dashboard/courses" && mine?.length) {
            const c = mine[Math.floor(r() * mine.length)]!;
            courseSeconds[c] = (courseSeconds[c] ?? 0) + part;
          }
          left -= part;
        }
        const total = Object.values(areaSeconds).reduce((n, v) => n + v, 0);
        if (started.getTime() + total * 1000 > now.getTime()) continue; // a session can't end after "now"
        rows.push({
          id: `demo-${idx}-${back}-${k}`,
          userId: u.id,
          role: u.role,
          day: key,
          startedAt: started.toISOString(),
          lastSeenAt: new Date(started.getTime() + total * 1000).toISOString(),
          seconds: total,
          areas: areaSeconds,
          courses: courseSeconds,
          device: mobile && r() < 0.85 ? "mobile" : "desktop",
          locale,
          expireAt: new Date(started.getTime() + USAGE_RETENTION_DAYS * 86400_000),
        });
      }
    }
  });
  return rows;
}
